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

ko.extenders.persistable = function(target, key) {
  // Persists a single observable (or observableArray) in cloud browser storage
  chrome.storage.sync.get(key, function(v) {
    // If the read failed, keep the value in memory only: don't start saving over what is stored.
    if (chrome.runtime.lastError || !v) return;

    // Set initial value from storage if present.
    if (v[key]) {
      target(v[key]);
    }

    // Subscribe to changes after initializing the value.
    target.subscribe(function(val) {
      var obj = {};
      obj[key] = val;
      chrome.storage.sync.set(obj);
    });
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

  // Save values from all observables.
  self.save = function(callback) {
    chrome.storage.sync.set(
      _(defs).mapObject(function(val, key) { return self[key](); }), callback
    );
  };

  // Set observable values from Chrome Storage
  chrome.storage.sync.get(_(defs).keys(), function(v) {
    _(v).each(function(val, key) {
      self[key](val);
    });
  });
};

var ProfileModel = function(name, items) {
  var self = this;

  var reservedNames = {
    "__always_on": "Always On",
    "__favorites": "Favorites"
  };

  self.name = ko.observable(name);
  self.items = ko.observableArray(items);

  self.reserved = ko.computed(function() {
    return self.name().startsWith("__");
  });

  self.hasItems = ko.computed(function() {
    return self.items().length > 0;
  });

  self.shortName = ko.pureComputed(function() {
    return reservedNames[self.name()] || _.str.prune(self.name(), 30);
  });

  self.contains = function(i) {
    // Check if a given item is present in the profile list.
    return _.contains(self.items(), i.id());
  };
};

var ProfileCollectionModel = function() {
  var self = this;

  self.items = ko.observableArray();
  self.localProfiles = ko.observable(undefined).extend({persistable: "localProfiles"});

  self.any = ko.computed(function() {
    return self.items().length > 0;
  });

  self.add = function(name, items) {
    self.items.push(new ProfileModel(name, items || []));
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

    var r = {};

    _(self.items()).each(function(i) {
      if (i.name()) {
        r[i.name()] = _(i.items()).uniq();
      }
    });

    // Try sync storage first. If it fails (usually the quota), store the profiles locally.
    chrome.storage.sync.set({profiles: r}, function() {
      if (!chrome.runtime.lastError) {
        self.localProfiles(false);
        self.state("loaded");
        callback(null);
        return;
      }
      chrome.storage.local.set({profiles: r}, function() {
        var error = chrome.runtime.lastError;
        if (error) {
          // Leave localProfiles alone: it still points to the copy that is stored.
          callback({reason: "write", message: error.message || "unknown error"});
          return;
        }
        // Point to the local copy only once it has been written.
        self.localProfiles(true);
        self.state("loaded");
        callback(null);
      });
    });
  };

  var sortFn = function(name) {
    // Add heading space to reserved profiles to sort at top.
    return (name.startsWith("__") ? " " : "") + name.toUpperCase();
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

  // done(error, profiles): error is a loadError when the read failed or returned something unusable.
  var readProfiles = function(area, done) {
    chrome.storage[area].get("profiles", function(v) {
      if (chrome.runtime.lastError || !v) {
        done(readError());
      } else if (!isValid(v.profiles)) {
        done({damaged: true});
      } else {
        done(null, v.profiles);
      }
    });
  };

  var fail = function(error) {
    self.loadError(error);
    self.state("failed");
  };

  var fill = function(profiles, state) {
    var names = _(profiles || {}).chain().keys().sortBy(sortFn).value();
    _(names).each(function(name) {
      self.items.push(new ProfileModel(name, profiles[name]));
    });
    self.state(state);
  };

  var load = function() {
    self.state("loading");
    self.loadError(null);

    chrome.storage.sync.get("localProfiles", function(v) {
      if (chrome.runtime.lastError || !v) {
        fail(readError());
        return;
      }

      // Pull profiles from sync or local storage as appropriate.
      var area = v.localProfiles ? "local" : "sync";

      readProfiles(area, function(error, profiles) {
        if (error) {
          fail(error);
        } else if (area === "local" && _.isUndefined(profiles)) {
          readProfiles("sync", function(syncError, synced) {
            if (syncError) {
              fail(syncError);
            } else {
              fill(synced, "fallback");
            }
          });
        } else {
          fill(profiles, "loaded");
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

  // Get the smallest available icon.
  var smallestIcon = function(icons) {
    var smallest = _(icons).chain().pluck('size').min().value();
    var icon = _(icons).find({size: smallest});
    return (icon && icon.url) || '';
  };

  self.id = ko.observable(item.id);
  self.name = ko.observable(item.name);
  self.type = item.type;
  self.mayDisable = item.mayDisable;
  self.isApp = ko.observable(item.isApp);
  self.icon = smallestIcon(item.icons);
  self.status = ko.observable(item.enabled);
  self.optionsUrl = ko.observable(item.optionsUrl);
  self.appLaunchUrl = item.appLaunchUrl; // hosted apps only
  self.installType = ko.observable(item.installType);

  self.disabled = ko.pureComputed(function() {
    return !self.status();
  });

  self.isDevelopment = ko.pureComputed(function() {
    return self.installType() === 'development';
  });

  self.shortName = ko.computed(function() {
    return _.str.prune(self.name(), 40);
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

  self.status.subscribe(function(value) {
    chrome.management.setEnabled(self.id(), value);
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

  // Initialize
  chrome.management.getAll(function(results) {
    _(results).chain()
      .sortBy(function(i) { return i.name.toUpperCase(); })
      .each(function(i) {
        if (i.name !== "Extensity" && i.type !== 'theme') {
          self.items.push(new ExtensionModel(i));
        }
      });
  });
};
