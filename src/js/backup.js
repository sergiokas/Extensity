// Backup page: download the stored options and profiles as a file, and restore them from one.

// The backup file: what is in it, how it is written and how it is read back. It is JSON:
//
//   {
//     "type": "extensity-backup",
//     "format": 1,
//     "created": "2026-12-31T15:04:05.000Z",
//     "extensityVersion": "1.18.0",
//     "options": {"showHeader": true, ...},
//     "profiles": {"Work": ["<extension id>", ...], "__always_on": [...]},
//     "profileOrder": ["Work", ...]
//   }
//
// `options`, `profiles` and `profileOrder` are what chrome.storage holds under those names (the options
// as one object). `created` and `extensityVersion` only describe the file.
//
// A file outlives the version that wrote it, both ways: an old backup is restored years later, and a
// new one in a browser that hasn't updated yet. The rules that keep both working are in AGENTS.md
// ("Backup file"): read them before changing what is written here or how it is read.
var BackupFile = (function() {
  var TYPE = "extensity-backup";

  // upgrades[n - 1] takes the contents of a format n file, as parsed, and returns them in format n + 1.
  // Reading runs the ones from the file's format onwards, so every format ever written stays readable:
  // add to the end, and never remove one. Empty while there has only been format 1.
  var upgrades = [];

  // The format this version writes, and the newest it reads. A new format is a new upgrade, so the two
  // can't disagree.
  var FORMAT = upgrades.length + 1;

  // More than a backup can be: chrome.storage.local, where the largest profiles are kept, holds 10 MB.
  // A larger file isn't read at all.
  var MAX_BYTES = 16 * 1024 * 1024;

  var isObject = function(value) {
    return _.isObject(value) && !_.isArray(value);
  };

  // _.values and _.keys, since Underscore would go through an object that has a numeric `length` as if
  // it were a list, and a file can hold anything.
  var isProfiles = function(profiles) {
    return isObject(profiles) && _(_.values(profiles)).every(function(ids) {
      return _.isArray(ids) && _(ids).every(_.isString);
    });
  };

  // The text of a backup file made at `created` (a Date). `options` is every option with its value;
  // `profiles` and `profileOrder` are as they are stored.
  var write = function(options, profiles, profileOrder, created) {
    return JSON.stringify({
      type: TYPE,
      format: FORMAT,
      created: created.toISOString(),
      extensityVersion: chrome.runtime.getManifest().version,
      options: options,
      profiles: profiles,
      profileOrder: profileOrder
    }, null, 2);
  };

  // Read the text of a file. `accepts(key, value)` says whether this version has an option `key` that
  // can hold `value`. Returns {error: reason} for a file that can't be restored:
  //   "notJson"    it isn't JSON
  //   "notBackup"  it is JSON, but not a backup file
  //   "newer"      it is in a format this version doesn't know, so a newer Extensity wrote it
  //   "damaged"    it is a backup file, but its options or profiles aren't what they should be
  // Otherwise {backup: {...}}, with what there is to restore:
  //   options       the options this version accepts; the others are left out and counted in `skipped`
  //   profiles      {name: [extension ids]}
  //   profileOrder  names, [] when there is no usable order
  //   created       a Date, or null when the file doesn't say
  //   version       the Extensity version that wrote it, or null
  var read = function(text, accepts) {
    var data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return {error: "notJson"};
    }
    if (!isObject(data) || data.type !== TYPE || !Number.isInteger(data.format) || data.format < 1) {
      return {error: "notBackup"};
    }
    if (data.format > FORMAT) return {error: "newer"};

    for (var format = data.format; format < FORMAT; format++) {
      data = upgrades[format - 1](data);
    }

    if (!isObject(data.options) || !isProfiles(data.profiles)) return {error: "damaged"};

    // An option this version doesn't have (a newer one wrote the file) is no reason to refuse the rest.
    var options = {};
    var skipped = 0;
    _(_.keys(data.options)).each(function(key) {
      if (accepts(key, data.options[key])) options[key] = data.options[key];
      else skipped++;
    });

    // A profile without a name is never stored.
    delete data.profiles[""];

    var created = _.isString(data.created) ? new Date(data.created) : null;
    var version = data.extensityVersion;

    return {backup: {
      options: options,
      skipped: skipped,
      profiles: data.profiles,
      // As with the stored one, an order that isn't usable just leaves the profiles alphabetical.
      profileOrder: _.isArray(data.profileOrder) ? _(data.profileOrder).filter(_.isString) : [],
      created: created && !isNaN(created.getTime()) ? created : null,
      version: _.isString(version) && /^\d+(\.\d+){0,3}$/.test(version) ? version : null
    }};
  };

  return {FORMAT: FORMAT, MAX_BYTES: MAX_BYTES, write: write, read: read};
})();

document.addEventListener("DOMContentLoaded", function() {

  var twoDigits = function(n) {
    return (n < 10 ? "0" : "") + n;
  };

  // extensity-backup-2026-12-31.json, with the date where the user is.
  var fileName = function(date) {
    return "extensity-backup-" + date.getFullYear() + "-" + twoDigits(date.getMonth() + 1) + "-" +
      twoDigits(date.getDate()) + ".json";
  };

  // Hand `text` to Chrome as a download called `name`. A link to a Blob with a `download` attribute
  // needs no permission (chrome.downloads would need one), and a large backup isn't turned into one
  // long data: URL.
  var saveFile = function(name, text) {
    var url = URL.createObjectURL(new Blob([text], {type: "application/json"}));
    var link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Chrome has the Blob by now; wait anyway before letting go of it.
    _.delay(function() { URL.revokeObjectURL(url); }, 10000);
  };

  var count = function(n, one, many) {
    return n + " " + (n === 1 ? one : many);
  };

  var BackupViewModel = function() {
    var self = this;

    // What is stored. A backup is written from these models and a restore is saved through them, so it
    // takes the same care as Save on the other pages: see their save() in engine.js.
    self.options = new OptionsCollection();
    self.profiles = new ProfileCollectionModel();

    // Both have their answer from storage, which may be that it couldn't be read.
    self.ready = ko.pureComputed(function() {
      return self.options.loaded() && self.profiles.state() !== "loading";
    });

    // A backup is being made or restored.
    self.busy = ko.observable(false);

    // What the models say about the stored options and profiles. Only meaningful while `ready`.
    var look = function() {
      var optionsError = self.options.loadError();
      var profilesError = self.profiles.state() === "failed" ? self.profiles.loadError() : null;
      return {
        optionsError: optionsError, // Chrome's message, or null
        profilesError: profilesError, // {damaged, message}, or null
        failed: !!(optionsError || profilesError),
        // The profiles kept in this browser are missing: these are the ones last synced.
        syncedCopy: self.profiles.state() === "fallback",
        // The profiles are kept in this browser only.
        local: !!self.profiles.localProfiles() && self.profiles.state() !== "fallback"
      };
    };

    // What the last finished read of storage found. The messages at the top of the page are written
    // from this copy, so that they don't blink while storage is read again for a backup or a restore.
    self.found = ko.observable({optionsError: null, profilesError: null, failed: false, syncedCopy: false, local: false});
    ko.computed(function() {
      if (self.ready()) self.found(look());
    });

    // Read what is stored again, then call `then`. The page may have been open for a while, and the
    // options or the profiles changed in another tab since. A backup has to hold what is stored now,
    // and a restore goes by it: which options it leaves alone, and where the profiles are kept.
    var refresh = function(then) {
      self.options.reload();
      self.profiles.reload();
      ko.when(self.ready, then);
    };

    // Messages at the top of the page share one shape: a bold title, then a detail sentence.
    var chromeSaid = function(message) {
      return "Chrome reported: “" + message + "”.";
    };

    self.loadFailed = ko.pureComputed(function() {
      return self.found().failed;
    });

    self.loadErrorTitle = ko.pureComputed(function() {
      var found = self.found();
      if (found.profilesError && found.profilesError.damaged) return "Your saved profiles are damaged.";
      if (found.optionsError && found.profilesError) return "Your options and profiles couldn't be loaded.";
      return found.profilesError ? "Your profiles couldn't be loaded." : "Your options couldn't be loaded.";
    });

    self.loadErrorDetail = ko.pureComputed(function() {
      var found = self.found();
      if (found.profilesError && found.profilesError.damaged) return "They aren't in a format Extensity can read.";
      var message = found.profilesError ? found.profilesError.message : found.optionsError;
      return message ? chromeSaid(message) + " This is usually temporary." : "";
    });

    self.showingSyncedCopy = ko.pureComputed(function() {
      return self.found().syncedCopy;
    });

    self.showQuotaNote = ko.pureComputed(function() {
      return self.found().local;
    });

    // Read the stored options and profiles again after a failed load.
    self.retry = function() {
      self.options.reload();
      self.profiles.reload();
    };

    // Back up

    // The name given to the last download, for the note below the button.
    self.downloaded = ko.observable(null);

    // Off while there is nothing that can be backed up. Not while `busy`: the button would lose the
    // keyboard focus for the moment the read takes.
    self.canDownload = ko.pureComputed(function() {
      return (self.ready() || self.busy()) && !self.loadFailed();
    });

    self.download = function() {
      if (self.busy()) return;
      self.busy(true);
      self.downloaded(null);
      refresh(function() {
        self.busy(false);
        // Never from a failed read: that file would hold the default options and no profiles, and
        // pass for a backup. The message at the top of the page says what went wrong.
        if (look().failed) return;
        var now = new Date();
        saveFile(fileName(now), BackupFile.write(self.options.values(), self.profiles.values(), self.profiles.order(), now));
        self.downloaded(fileName(now));
      });
    };

    // Restore

    // The backup that was chosen, once it has been read and found usable: what BackupFile.read
    // returns, plus the file's `name`. Nothing is stored until Restore.
    self.chosen = ko.observable(null);

    // {name, reason} when the chosen file can't be restored: a reason from BackupFile.read, "tooLarge"
    // or "unreadable".
    self.fileError = ko.observable(null);

    // {part, error} when a restore failed: `error` is what save() reported for the "profiles" or the
    // "options". The profiles are saved first, so with "options" they were restored.
    self.restoreError = ko.observable(null);

    // The name of the file that was last restored, for the note below the button.
    self.restored = ko.observable(null);

    self.fileErrorTitle = ko.pureComputed(function() {
      var error = self.fileError();
      return error ? "“" + prune(error.name, 60) + "” can't be restored." : "";
    });

    self.fileErrorDetail = ko.pureComputed(function() {
      var reason = self.fileError() && self.fileError().reason;
      var why = {
        tooLarge: "It is too large to be an Extensity backup.",
        unreadable: "Chrome couldn't read the file.",
        notJson: "It isn't an Extensity backup, or it was cut short or changed.",
        notBackup: "It isn't an Extensity backup.",
        newer: "It was made by a newer version of Extensity. Update Extensity, then restore it.",
        damaged: "It is an Extensity backup, but the options or profiles in it are damaged."
      };
      return reason ? why[reason] + " Nothing was changed." : "";
    });

    self.restoreErrorTitle = ko.pureComputed(function() {
      var failed = self.restoreError();
      return failed && failed.part === "options" ? "Only your profiles were restored." : "The backup couldn't be restored.";
    });

    self.restoreErrorDetail = ko.pureComputed(function() {
      var failed = self.restoreError();
      if (!failed) return "";
      var said = failed.error.reason === "write" ? chromeSaid(failed.error.message) : "What is stored now couldn't be read.";
      if (failed.part === "options") {
        return "Your options couldn't be saved, and are as they were. " + said + " Click “Restore” to try again.";
      }
      return said + " Nothing was changed, so you can try again.";
    });

    self.anyMessage = ko.pureComputed(function() {
      return self.loadFailed() || !!self.fileError() || !!self.restoreError() || self.showingSyncedCopy() ||
        self.showQuotaNote();
    });

    self.choose = function() {
      document.getElementById("file").click();
    };

    // Take the chosen backup away. Its buttons go with it, one of which has the keyboard focus: that
    // goes to the button above them, or the next Tab would start from the top of the page.
    var dismiss = function() {
      self.chosen(null);
      document.getElementById("choose").focus();
    };

    self.fileChosen = function(data, e) {
      var input = e.target;
      var file = input.files[0];
      input.value = ""; // or choosing the same file once more wouldn't be a change
      if (!file) return;

      self.chosen(null);
      self.fileError(null);
      self.restoreError(null);
      self.restored(null);

      var refuse = function(reason) {
        self.fileError({name: file.name, reason: reason});
      };

      if (file.size > BackupFile.MAX_BYTES) {
        refuse("tooLarge");
        return;
      }

      var reader = new FileReader();
      reader.onload = function() {
        var result = BackupFile.read(reader.result, self.options.accepts);
        if (result.error) refuse(result.error);
        else self.chosen(_.extend({name: file.name}, result.backup));
      };
      reader.onerror = function() {
        refuse("unreadable");
      };
      reader.readAsText(file);
    };

    self.chosenName = ko.pureComputed(function() {
      return self.chosen() ? self.chosen().name : "";
    });

    // "Made on <date> with Extensity <version>.", as far as the file says.
    self.chosenOrigin = ko.pureComputed(function() {
      var backup = self.chosen();
      if (!backup || !(backup.created || backup.version)) return "";
      return "Made" + (backup.created ? " on " + backup.created.toLocaleString() : "") +
        (backup.version ? " with Extensity " + backup.version : "") + ".";
    });

    // What the chosen backup holds, a line for each kind of thing. A backup with hundreds of profiles
    // names the first ones only.
    var NAMED = 12;
    self.chosenContents = ko.pureComputed(function() {
      var backup = self.chosen();
      if (!backup) return [];

      var listed = self.profiles.listed(backup.profiles, backup.profileOrder);
      var own = _(listed).reject(function(p) { return p.reserved(); });
      var names = _(own).chain().first(NAMED).map(function(p) { return p.shortName(); }).value().join(", ");
      if (own.length > NAMED) names += " and " + (own.length - NAMED) + " more";

      var lines = [count(_.size(backup.options), "option", "options")];
      lines.push(own.length ? count(own.length, "profile", "profiles") + ": " + names : "No profiles");
      // Always On and Favorites, when they have something in them.
      _(listed).each(function(p) {
        if (p.reserved() && p.hasItems()) {
          lines.push(p.shortName() + ": " + count(p.items().length, "extension", "extensions"));
        }
      });
      return lines;
    });

    self.chosenSkipped = ko.pureComputed(function() {
      var skipped = self.chosen() ? self.chosen().skipped : 0;
      if (!skipped) return "";
      return count(skipped, "option in it isn't", "options in it aren't") +
        " known to this version of Extensity, and will be skipped.";
    });

    self.canRestore = ko.pureComputed(function() {
      return self.ready() || self.busy(); // as with canDownload
    });

    self.cancel = function() {
      dismiss();
    };

    self.restore = function() {
      var backup = self.chosen();
      if (!backup || self.busy()) return;
      self.busy(true);
      self.restoreError(null);
      self.restored(null);

      var done = function(error) {
        self.busy(false);
        self.restoreError(error);
        if (error) return;
        self.restored(backup.name);
        if (self.chosen() === backup) dismiss(); // not a file chosen while this one was being restored
      };

      refresh(function() {
        // After a failed load there is no telling what the restore replaces: only if the user says so.
        var overwrite = look().failed;
        if (overwrite && !confirm("What is stored now couldn't be loaded.\n\n" +
            "Restoring will replace it with the options and profiles in this backup, and it can't be recovered. Restore anyway?")) {
          self.busy(false);
          return;
        }

        if (!self.profiles.replace(backup.profiles, backup.profileOrder)) {
          // Not expected: BackupFile.read lets fewer profiles through than the collection takes.
          self.busy(false);
          dismiss();
          self.fileError({name: backup.name, reason: "damaged"});
          return;
        }

        // The profiles first: they are what can't be made again, and the write that can fail for
        // being too large. Each save leaves what is stored as it was when it fails.
        self.profiles.save(function(error) {
          if (error) {
            done({part: "profiles", error: error});
            return;
          }
          // Options that aren't in the backup keep the value that was just read.
          self.options.assign(backup.options);
          self.options.save(function(error) {
            done(error ? {part: "options", error: error} : null);
          }, overwrite);
        }, overwrite);
      });
    };
  };

  vm = new BackupViewModel();

  ko.bindingProvider.instance = new ko.secureBindingsProvider({});
  ko.applyBindings(vm, document.getElementById('messages'));
  ko.applyBindings(vm, document.getElementById('backup'));
});
