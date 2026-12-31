// Shared Knockout extenders and models, loaded by every page after the libraries and before the page script.

ko.extenders.pluckable = function(target, option) {
  // Pluck an iterable by an observable field
  target.pluck = ko.computed(function() {
    return _(target()).map(function(i) { return i[option](); });
  });
};

ko.extenders.toggleable = function(target, option) {
  // Toggles for extension collections
  target.toggle = function(filterFn) {
    _(target()).chain().filter(filterFn).each(function(i) { i.toggle(); });
  };
  target.enable = function(filterFn) {
    _(target()).chain().filter(filterFn).each(function(i) { i.enable(); });
  };
  target.disable = function(filterFn) {
    _(target()).chain().filter(filterFn).each(function(i) { i.disable(); });
  };
};

// Read keys from chrome.storage.sync. Reads asked for in the same turn (every model a page builds at
// startup) go out as one request, and their callbacks run one after the other when it is answered, so
// the page updates once. Each callback gets the whole result and can check chrome.runtime.lastError,
// as in a callback given to chrome.storage itself. A failed request fails for all of them.
var syncRead = (function() {
  var pending = null;

  var flush = function() {
    var batch = pending;
    pending = null;
    chrome.storage.sync.get(_(batch).chain().pluck("keys").flatten().uniq().value(), function(v) {
      _(batch).each(function(read) {
        try {
          read.callback(v);
        } catch (e) {
          // One reader's error mustn't keep the others from getting their answer. Report it later.
          setTimeout(function() { throw e; }, 0);
        }
      });
    });
  };

  return function(keys, callback) {
    if (!pending) {
      pending = [];
      Promise.resolve().then(flush);
    }
    pending.push({keys: keys, callback: callback});
  };
})();

ko.extenders.persistable = function(target, key) {
  // Persists a single observable (or observableArray) in cloud browser storage

  // True once the stored value was read, or that read failed. Until then the value isn't the stored one,
  // and a change to it isn't saved.
  target.loaded = ko.observable(false);

  // Chrome's message when the stored value couldn't be read, otherwise null. Changes are then never
  // saved, so that they don't replace a value nobody has seen: the value is only in memory.
  target.loadError = ko.observable(null);

  // Chrome's message when the last write failed, otherwise null. The value is then only in memory.
  target.saveError = ko.observable(null);

  var written = function() {
    var error = chrome.runtime.lastError;
    target.saveError(error ? (error.message || "unknown error") : null);
  };

  syncRead(key, function(v) {
    var error = chrome.runtime.lastError;
    if (error || !v) {
      // Keep the value in memory only: don't start saving over what is stored.
      target.loadError((error && error.message) || "no data returned");
      target.loaded(true);
      return;
    }

    // Set initial value from storage if present.
    if (v[key]) {
      target(v[key]);
    }

    // Subscribe to changes after initializing the value.
    target.subscribe(function(val) {
      if (_.isUndefined(val)) {
        // chrome.storage ignores a write of undefined, which would leave the old value stored.
        chrome.storage.sync.remove(key, written);
        return;
      }
      var obj = {};
      obj[key] = val;
      chrome.storage.sync.set(obj, written);
    });
    target.loaded(true);
  });
};

ko.extenders.countable = function(target, option) {
  target.count = ko.computed(function() {
    return target().length;
  });

  target.any = ko.computed(function() {
    return target().length > 0;
  });

  target.many = ko.computed(function() {
    return target().length > 1;
  });

  target.none = ko.computed(function() {
    return target().length === 0;
  });
};

// Shorten a string to about `length` characters without cutting a word in half, and end it with "...".
// Strings that fit are returned as they are. (Same results as prune() in underscore.string 2.4.0, which
// this replaces, except for a first word longer than `length`: that is cut, where the library left only
// the "...".)
var prune = function(str, length) {
  str = String(str);
  if (str.length <= length) return str;

  // Letters become "A" and everything else a space, so \w and \s see words in any alphabet.
  var template = str.slice(0, length + 1).replace(/.(?=\W*\w*$)/g, function(c) {
    return c.toUpperCase() !== c.toLowerCase() ? "A" : " ";
  });
  if (/\w\w$/.test(template)) {
    // The cut falls inside a word: drop the word.
    template = template.replace(/\s*\S+$/, "");
    if (!template) return str.slice(0, length) + "...";
  } else {
    template = template.slice(0, template.length - 1).replace(/\s+$/, "");
  }
  return template.length + 3 > str.length ? str : str.slice(0, template.length) + "...";
};

var fadeOutMessage = function(id) {
  var el = document.getElementById(id);
  el.className = "visible";
  _.delay(function() { el.className = "fadeout"; }, 2000);
};

var OptionsCollection = function() {
  var self = this;

  // Options and defaults
  var defs = {
    showHeader   : true,
    groupApps    : true,
    appsFirst    : false,
    enabledFirst : false,
    searchBox    : true,
    showOptions  : true,
    keepAlwaysOn : false,
    showReserved : false
  };

  // Define observables.
  _(defs).each(function(def, key) {
    self[key] = ko.observable(def);
  });

  // True once the stored values were read, or the read failed and the defaults stay.
  self.loaded = ko.observable(false);

  // Chrome's message when the read failed, otherwise null. The observables then hold the defaults, not
  // what is stored, and saving needs `overwrite`.
  self.loadError = ko.observable(null);

  self.canSave = ko.pureComputed(function() {
    return self.loaded();
  });

  // Every option with its current value, as it is stored.
  self.values = function() {
    return _(defs).mapObject(function(val, key) { return self[key](); });
  };

  // Whether `value` can be the value of an option called `key`: there is such an option, and it holds
  // that kind of value. For values that come from outside, such as a backup file.
  self.accepts = function(key, value) {
    return _.has(defs, key) && typeof value === typeof defs[key];
  };

  // Set the options named in `values` (as values() gives them) that are accepted; the others keep the
  // value they have. Nothing is stored until save().
  self.assign = function(values) {
    // By its keys: Underscore would go through an object that has a numeric `length` as a list.
    _(_.keys(values)).each(function(key) {
      if (self.accepts(key, values[key])) self[key](values[key]);
    });
  };

  // Save values from all observables.
  self.save = function(callback, overwrite) {
    // callback(error): error is null on success. Otherwise nothing was written, and error is
    // {reason: "loading"}, {reason: "notLoaded"} (failed load, no overwrite) or {reason: "write", message}.
    callback = callback || function() {};

    // Saving writes every option. After an unfinished or failed load those are the defaults, which
    // would replace the stored options: only with `overwrite`.
    if (!self.loaded()) {
      callback({reason: "loading"});
      return;
    }
    if (self.loadError() && !overwrite) {
      callback({reason: "notLoaded"});
      return;
    }

    chrome.storage.sync.set(self.values(), function() {
      var error = chrome.runtime.lastError;
      if (error) {
        callback({reason: "write", message: error.message || "unknown error"});
        return;
      }
      self.loadError(null);
      callback(null);
    });
  };

  // Set observable values from Chrome Storage
  var load = function() {
    syncRead(_(defs).keys(), function(v) {
      var error = chrome.runtime.lastError;
      if (error || !v) {
        self.loadError((error && error.message) || "no data returned");
      } else {
        self.loadError(null);
        // An option that isn't stored has its default. (The result may hold keys other models asked for.)
        _(defs).each(function(def, key) {
          self[key](_.has(v, key) ? v[key] : def);
        });
      }
      self.loaded(true);
    });
  };

  // Read the stored options again, dropping changes that weren't saved. Ignored while a load is running.
  self.reload = function() {
    if (!self.loaded()) return;
    self.loaded(false);
    load();
  };

  load();
};

var ProfileModel = function(name, items) {
  var self = this;

  var reservedNames = {
    "__always_on": "Always On",
    "__favorites": "Favorites"
  };

  self.name = ko.observable(name);
  self.items = ko.observableArray(items);

  // The name it was last loaded or saved under; differs from name() after a rename, until the next save.
  self.storedName = name;

  self.reserved = ko.computed(function() {
    return self.name().startsWith("__");
  });

  self.hasItems = ko.computed(function() {
    return self.items().length > 0;
  });

  self.shortName = ko.pureComputed(function() {
    // _.has: a profile may be named "constructor" or "toString".
    return _.has(reservedNames, self.name()) ? reservedNames[self.name()] : prune(self.name(), 30);
  });

  // The whole name, for a tooltip where shortName was cut.
  self.fullName = ko.pureComputed(function() {
    return _.has(reservedNames, self.name()) ? reservedNames[self.name()] : self.name();
  });

  self.contains = function(i) {
    // Check if a given item is present in the profile list.
    return _.contains(self.items(), i.id());
  };
};

var ProfileCollectionModel = function() {
  var self = this;

  self.items = ko.observableArray();
  // True when the profiles live in local storage (they outgrew the sync quota). Mirrors sync
  // `localProfiles`, which says where to read them from: set by a load, and by a save once it is stored.
  self.localProfiles = ko.observable(undefined);

  // What sync `localProfiles` is known to hold: true or false after a load or save that worked, undefined
  // when it couldn't be read.
  var storedPointer;
  var pointTo = function(local) {
    storedPointer = local;
    self.localProfiles(local);
  };

  self.any = ko.computed(function() {
    return self.items().length > 0;
  });

  // Alphabetical order ignores case. Names that are the same apart from case ("Work", "work") go by
  // their exact spelling, so that a set of names has one alphabetical order: otherwise either order
  // of those two would count as alphabetical, and moving one past the other would never be saved.
  var alphabetical = function(list, nameOf) {
    return _(list).chain()
      .sortBy(nameOf)
      .sortBy(function(i) { return nameOf(i).toUpperCase(); })
      .value();
  };

  var profileName = function(profile) {
    return profile.name();
  };

  // Always On and Favorites first, then the profiles named in `order` (a stored `profileOrder`) in that
  // order, then the rest alphabetically.
  var arrange = function(profiles, order) {
    return _(alphabetical(profiles, profileName)).sortBy(function(p) {
      if (p.reserved()) return -1;
      var at = _(order).indexOf(p.name());
      return at === -1 ? order.length : at;
    });
  };

  // The profiles the user made, as they are listed. These can be put in any order; Always On and
  // Favorites can't, and aren't among them.
  self.sortable = ko.pureComputed(function() {
    return _(self.items()).reject(function(p) { return p.reserved(); });
  }).extend({countable: null});

  // The names of those profiles in the order they were put in by hand, as stored in `profileOrder`.
  // Empty while they are in alphabetical order, which needs nothing stored.
  self.order = ko.pureComputed(function() {
    var names = _(self.sortable()).map(profileName);
    return _.isEqual(names, alphabetical(names, _.identity)) ? [] : names;
  });

  self.customOrder = ko.pureComputed(function() {
    return self.order().length > 0;
  });

  // Back to alphabetical order.
  self.sortByName = function() {
    self.items(arrange(self.items(), []));
  };

  // Make a change that could put a profile out of alphabetical order (a new one, a new name) without
  // turning that into an order chosen by hand: profiles that were alphabetical before are sorted again.
  var keepingOrder = function(change) {
    var custom = self.customOrder();
    change();
    if (!custom) self.sortByName();
  };

  // Returns the new profile. It goes last in an order chosen by hand, otherwise where its name belongs.
  self.add = function(name, items) {
    var profile = new ProfileModel(name, items || []);
    keepingOrder(function() { self.items.push(profile); });
    return profile;
  };

  self.rename = function(profile, name) {
    keepingOrder(function() { profile.name(name); });
  };

  // Put `profile` at `index` (from 0) among the sortable profiles; the ones in between shift by one.
  self.move = function(profile, index) {
    var others = _(self.sortable()).without(profile);
    if (others.length === self.sortable().length) return; // not one of them
    index = Math.max(0, Math.min(index, others.length));
    if (self.sortable()[index] === profile) return; // already there: nothing to redraw
    others.splice(index, 0, profile);
    self.items(_(self.items()).filter(function(p) { return p.reserved(); }).concat(others));
  };

  self.find = function(name) {
    return _(self.items()).find(function(i) { return i.name() === name; });
  };

  self.findOrCreate = function(name) {
    return self.find(name) || new ProfileModel(name, []);
  };

  self.alwaysOn = function() {
    return self.findOrCreate("__always_on");
  };

  self.favorites = function() {
    return self.findOrCreate("__favorites");
  };

  self.remove = function(profile) {
    self.items.remove(profile);
  };

  self.exists = function(name) {
    return !_(self.find(name)).isUndefined();
  };

  // Where the stored profiles came from:
  //   "loading"   the storage reads haven't been answered yet. Can't be saved.
  //   "loaded"    read from the area localProfiles points to (an empty result means none are saved).
  //   "fallback"  localProfiles says this browser holds the profiles, but it has none (local storage
  //               wiped, e.g. by a reinstall, or this is another computer). Showing the older copy kept
  //               in sync storage.
  //   "failed"    a read failed, or returned something that isn't a profiles object (see loadError).
  //               items is empty. Saving needs `overwrite`, since it replaces what couldn't be loaded.
  self.state = ko.observable("loading");

  // When state is "failed": {damaged: true} if the stored value isn't usable, otherwise
  // {damaged: false, message: <Chrome's error>} for a read that failed. null otherwise.
  self.loadError = ko.observable(null);

  self.canSave = ko.pureComputed(function() {
    return self.state() !== "loading";
  });

  // The profiles as they are stored: {name: [extension ids]}. One without a name is left out.
  self.values = function() {
    var r = {};
    _(self.items()).each(function(i) {
      if (i.name()) {
        // Not r[name] = ...: for a profile named "__proto__" that sets r's prototype and stores nothing.
        Object.defineProperty(r, i.name(), {
          value: _(i.items()).uniq(), enumerable: true, writable: true, configurable: true
        });
      }
    });
    return r;
  };

  self.save = function(callback, overwrite) {
    // callback(error): error is null on success. Otherwise nothing was written, and error is
    // {reason: "loading"}, {reason: "notLoaded"} (failed load, no overwrite) or {reason: "write", message}.
    callback = callback || function() {};

    // Saving replaces the stored profiles with what is in memory. After an unfinished load that would
    // erase them, and after a failed one it erases whatever couldn't be loaded: only with `overwrite`.
    if (self.state() === "loading") {
      callback({reason: "loading"});
      return;
    }
    if (self.state() === "failed" && !overwrite) {
      callback({reason: "notLoaded"});
      return;
    }

    var r = self.values();

    var failed = function(error) {
      callback({reason: "write", message: (error && error.message) || "unknown error"});
    };

    var saved = function(local) {
      followRenames();
      pointTo(local);
      self.state("loaded");
      callback(null);
    };

    // The order goes with the profiles it describes: same write, same area.
    var order = self.order();

    // Try sync storage first, in one write with the pointer, so the two can't disagree.
    chrome.storage.sync.set({profiles: r, profileOrder: order, localProfiles: false}, function() {
      if (!chrome.runtime.lastError) {
        saved(false);
        return;
      }
      // It failed (usually the quota): store the profiles locally.
      chrome.storage.local.set({profiles: r, profileOrder: order}, function() {
        if (chrome.runtime.lastError) {
          // The pointer is untouched: it still points to the copy that is stored.
          failed(chrome.runtime.lastError);
          return;
        }
        // Point to the local copy only once it has been written.
        if (storedPointer === true) {
          saved(true);
          return;
        }
        chrome.storage.sync.set({localProfiles: true}, function() {
          if (chrome.runtime.lastError) {
            // Without the pointer the local copy isn't the one that gets loaded, so this save didn't
            // take effect. Don't report it as saved.
            failed(chrome.runtime.lastError);
            return;
          }
          saved(true);
        });
      });
    });
  };

  // The popup remembers the active profile by its name (sync `activeProfile`). After a save that
  // renamed that profile, point it at the new name so the profile keeps its check mark.
  var followRenames = function() {
    var renames = [];
    _(self.items()).each(function(p) {
      if (p.storedName !== p.name()) renames.push({from: p.storedName, to: p.name()});
      p.storedName = p.name();
    });
    if (!renames.length) return;

    chrome.storage.sync.get("activeProfile", function(v) {
      if (chrome.runtime.lastError || !v) return;
      var rename = _(renames).find(function(r) { return r.from === v.activeProfile; });
      if (!rename) return;
      chrome.storage.sync.set({activeProfile: rename.to}, function() {
        // If this fails the profile only loses its check mark.
        return chrome.runtime.lastError;
      });
    });
  };

  // Stored profiles are {name: [extension ids]}; undefined means none were ever saved in that area.
  var isValid = function(profiles) {
    return _.isUndefined(profiles) ||
      (_.isObject(profiles) && !_.isArray(profiles) && !_.isFunction(profiles) && _(profiles).every(_.isArray));
  };

  // The loadError for a failed read: call it inside the storage callback, while lastError is set.
  var readError = function() {
    var error = chrome.runtime.lastError;
    return {damaged: false, message: (error && error.message) || "no data returned"};
  };

  var fail = function(error) {
    self.loadError(error);
    self.state("failed");
  };

  // Models for stored profiles ({name: [extension ids]}), in no particular order.
  var modelsOf = function(profiles) {
    return _(profiles || {}).chain().keys().map(function(name) {
      return new ProfileModel(name, profiles[name]);
    }).value();
  };

  // A stored `profileOrder` only says how to list the profiles, so one that is missing or unusable just
  // leaves them alphabetical.
  var usable = function(order) {
    return _.isArray(order) ? order : [];
  };

  // Show stored profiles, or fail if they aren't usable. `order` is the `profileOrder` stored with them.
  var fill = function(profiles, order, state) {
    if (!isValid(profiles)) {
      fail({damaged: true});
      return;
    }
    // One update for all of them, together with any profile added while they were loading.
    self.items(arrange(self.items().concat(modelsOf(profiles)), usable(order)));
    self.state(state);
  };

  // Stored profiles and the `profileOrder` that goes with them (from a backup file, say) as models, in
  // the order a load would list them. The collection isn't changed.
  self.listed = function(profiles, order) {
    return arrange(modelsOf(profiles), usable(order));
  };

  // Replace the profiles in memory with stored ones, as when restoring a backup. Nothing is stored
  // until save(). Returns false, changing nothing, if `profiles` isn't a profiles object.
  self.replace = function(profiles, order) {
    if (_.isUndefined(profiles) || !isValid(profiles)) return false;
    self.items(self.listed(profiles, order));
    return true;
  };

  var load = function() {
    self.state("loading");
    self.loadError(null);
    storedPointer = undefined;
    self.localProfiles(undefined);

    // localProfiles says which area holds the profiles. The sync copy comes in the same read: it is
    // the one to show unless localProfiles is set, and the fallback when the local copy is missing.
    syncRead(["localProfiles", "profiles", "profileOrder"], function(v) {
      if (chrome.runtime.lastError || !v) {
        fail(readError());
        return;
      }
      pointTo(!!v.localProfiles);
      if (!v.localProfiles) {
        fill(v.profiles, v.profileOrder, "loaded");
        return;
      }
      chrome.storage.local.get(["profiles", "profileOrder"], function(local) {
        if (chrome.runtime.lastError || !local) {
          fail(readError());
        } else if (_.isUndefined(local.profiles)) {
          fill(v.profiles, v.profileOrder, "fallback");
        } else {
          fill(local.profiles, local.profileOrder, "loaded");
        }
      });
    });
  };

  // Read the stored profiles again, dropping what is in memory. Ignored while a load is running.
  self.reload = function() {
    if (self.state() === "loading") return;
    self.items([]);
    load();
  };

  load();
};

var ExtensionModel = function(item) {
  var self = this;

  // Icons are drawn 16 px wide, which is 32 real pixels on the high-density screens many Chromebooks
  // have: take the smallest icon that is at least 32, or the largest there is. An extension with no
  // icons gets Chrome's default one (a missing image would show as an empty box).
  var iconFor = function(item) {
    var icons = _(item.icons || []).sortBy('size');
    var icon = _(icons).find(function(i) { return i.size >= 32; }) || _(icons).last();
    return (icon && icon.url) || ('chrome://extension-icon/' + item.id + '/32/0');
  };

  self.id = ko.observable(item.id);
  self.name = ko.observable(item.name);
  self.type = item.type;
  self.mayDisable = item.mayDisable;
  self.isApp = ko.observable(item.isApp);
  self.icon = iconFor(item);
  self.status = ko.observable(item.enabled);
  self.optionsUrl = ko.observable(item.optionsUrl);
  self.appLaunchUrl = item.appLaunchUrl; // hosted apps only
  self.installType = ko.observable(item.installType);

  self.disabled = ko.pureComputed(function() {
    return !self.status();
  });

  // For screen readers: an extension is a switch that is on or off, an app is a button that launches it.
  self.role = item.isApp ? "button" : "switch";
  self.ariaChecked = ko.pureComputed(function() {
    return item.isApp ? null : (self.status() ? "true" : "false");
  });

  self.isDevelopment = ko.pureComputed(function() {
    return self.installType() === 'development';
  });

  self.shortName = ko.computed(function() {
    return prune(self.name(), 40);
  });

  self.toggle = function() {
    self.status(!self.status());
  };

  self.enable = function() {
    self.status(true);
  };

  self.disable = function() {
    self.status(false);
  };

  // Set while `status` is being corrected to what Chrome reports, which mustn't be sent back to Chrome.
  var correcting = false;

  self.status.subscribe(function(value) {
    if (correcting) return;
    chrome.management.setEnabled(self.id(), value, function() {
      if (!chrome.runtime.lastError) return;
      // Chrome refused (a policy, a permissions prompt that was declined, an extension removed since
      // the page loaded). Show the state the extension is really in, not the one that was asked for.
      chrome.management.get(self.id(), function(info) {
        var actual = (chrome.runtime.lastError || !info) ? !value : info.enabled;
        correcting = true;
        self.status(actual);
        correcting = false;
      });
    });
  });
};

var ExtensionCollectionModel = function() {
  var self = this;

  self.items = ko.observableArray();

  var typeFilter = function(types) {
    return _(self.items()).filter(function(i) { return _(types).contains(i.type); });
  };

  self.extensions = ko.computed(function() {
    return _(typeFilter(['extension'])).filter(function(i) { return i.mayDisable; });
  }).extend({pluckable: 'id', toggleable: null});

  self.apps = ko.computed(function() {
    return typeFilter(["hosted_app", "packaged_app", "legacy_packaged_app"]);
  }).extend({pluckable: 'id', toggleable: null});

  // Enabled extensions
  self.enabled = ko.pureComputed(function() {
    return _(self.extensions()).filter(function(i) { return i.status(); });
  }).extend({pluckable: 'id', toggleable: null});

  // Disabled extensions
  self.disabled = ko.pureComputed(function() {
    return _(self.extensions()).filter(function(i) { return !i.status(); });
  }).extend({pluckable: 'id', toggleable: null});

  // Find a single extension model by id
  self.find = function(id) {
    return _(self.items()).find(function(i) { return i.id() === id; });
  };

  // True once chrome.management has answered.
  self.loaded = ko.observable(false);

  // Initialize
  chrome.management.getAll(function(results) {
    // Leave out Extensity itself, by id: another extension may use the same name.
    var models = _(results).chain()
      .filter(function(i) { return i.id !== chrome.runtime.id && i.type !== 'theme'; })
      .sortBy(function(i) { return i.name.toUpperCase(); })
      .map(function(i) { return new ExtensionModel(i); })
      .value();
    // One update for the whole list: adding items one at a time re-renders it for each.
    self.items(models);
    self.loaded(true);
  });
};
