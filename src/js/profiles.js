document.addEventListener("DOMContentLoaded", function() {

  var ProfilesViewModel = function() {
    var self = this;

    self.exts = new ExtensionCollectionModel();
    self.profiles = new ProfileCollectionModel();
    self.currentProfile = ko.observable();
    self.addName = ko.observable("");
    self.saveError = ko.observable(null); // the error from the last save, if it failed
    // Why the name just typed (for a new profile, or a rename) was refused: "reserved" or "taken".
    self.nameError = ko.observable(null);

    self.nameRefused = ko.pureComputed(function() {
      return !!self.nameError();
    });

    self.nameErrorDetail = ko.pureComputed(function() {
      if (self.nameError() === "taken") return "There is already a profile with that name.";
      return "Profile names can't start with two underscores.";
    });

    // Messages at the top of the page share one shape: a bold title, then a detail sentence.
    var chromeSaid = function(message) {
      return "Chrome reported: “" + message + "”.";
    };

    self.loadFailed = ko.pureComputed(function() {
      return self.profiles.state() === "failed";
    });

    self.loadErrorTitle = ko.pureComputed(function() {
      var error = self.profiles.loadError();
      return error && error.damaged ? "Your saved profiles are damaged." : "Your profiles couldn't be loaded.";
    });

    self.loadErrorDetail = ko.pureComputed(function() {
      var error = self.profiles.loadError();
      if (!error) return "";
      if (error.damaged) return "They aren't in a format Extensity can read.";
      return chromeSaid(error.message) + " This is usually temporary.";
    });

    self.saveErrorDetail = ko.pureComputed(function() {
      var error = self.saveError();
      if (!error) return "";
      if (error.reason === "loading") return "They are still loading. Nothing was changed.";
      if (error.reason === "notLoaded") return "They couldn't be loaded, and saving would replace them. Nothing was changed.";
      return chromeSaid(error.message) + " Nothing was changed, so you can try again.";
    });

    self.showingSyncedCopy = ko.pureComputed(function() {
      return self.profiles.state() === "fallback";
    });

    // The quota note says the profiles live in this browser, which isn't so while showing the synced copy.
    self.showQuotaNote = ko.pureComputed(function() {
      return !!self.profiles.localProfiles() && !self.showingSyncedCopy();
    });

    self.anyMessage = ko.pureComputed(function() {
      return self.loadFailed() || !!self.saveError() || self.nameRefused() || self.showingSyncedCopy() ||
        self.showQuotaNote();
    });

    // What Save would store, in a form that can be compared: the profiles, then the order they were
    // put in by hand (empty while alphabetical). The order of the ids in a profile doesn't matter, and
    // neither does an Always On or Favorites that was opened but left empty.
    var stored = function() {
      var profiles = _(self.profiles.items()).filter(function(p) {
        return p.name() && !(p.reserved() && !p.hasItems());
      });
      return JSON.stringify([_(profiles).chain().map(function(p) {
        return [p.name(), _(p.items()).uniq().sort()];
      }).sortBy(0).value(), self.profiles.order()]);
    };

    // What the page held when it was last loaded or saved; null until then.
    self.lastSaved = ko.observable(null);
    self.profiles.state.subscribe(function(state) {
      if (state !== "loading") self.lastSaved(stored());
    });

    // There are edits that Save hasn't stored yet.
    self.dirty = ko.pureComputed(function() {
      return self.lastSaved() !== null && self.profiles.state() !== "loading" && stored() !== self.lastSaved();
    });

    self.currentName = ko.pureComputed(function() {
      return self.currentProfile() ? self.currentProfile().name() : null;
    });

    self.editable = ko.computed(function() {
      return self.currentProfile() || false;
    });

    // Always On and Favorites keep their names.
    self.renamable = ko.pureComputed(function() {
      return !!self.currentProfile() && !self.currentProfile().reserved();
    });

    // The name field above the extension list. Writing to it (Enter, or leaving the field) renames the
    // selected profile, unless the name is empty, reserved or taken: then the field goes back.
    self.renameTo = ko.pureComputed({
      read: function() {
        return self.currentName();
      },
      write: function(value) {
        var profile = self.currentProfile();
        var name = String(value).trim();
        var other = self.profiles.find(name);

        if (!name || name === profile.name()) {
          self.nameError(null);
        } else if (name.startsWith("__")) {
          self.nameError("reserved");
        } else if (other && other !== profile) {
          self.nameError("taken");
        } else {
          self.nameError(null);
          self.profiles.rename(profile, name);
        }
        self.renameTo.notifySubscribers(profile.name()); // put the field back if nothing changed
      }
    });

    self.select = function(data) {
      self.nameError(null);
      self.currentProfile(data);
    };

    self.selectAlwaysOn = function() {
      self.selectReserved("always_on");
    };

    self.selectFavorites = function() {
      self.selectReserved("favorites");
    };

    self.selectReserved = function(name) {
      self.nameError(null);
      // Always On and Favorites start empty: pre-ticking every enabled extension would make all of
      // them favorites, or always on, with one careless Save.
      self.findOrAdd("__" + name, []);
    };

    self.selectByIndex = function(idx) {
      self.currentProfile(self.profiles.items()[idx]);
    };

    // Select the profile with this name, creating it with `items` (extension ids) if there is none.
    self.findOrAdd = function(name, items) {
      var p = self.profiles.find(name);
      self.currentProfile(p || self.profiles.add(name, items));
    };

    // The name typed in the form.
    self.add = function() {
      var name = self.addName();
      if (!name) return;

      // "__" marks the built-in profiles (Always On, Favorites). A typed one would be saved but never
      // listed, so it is refused. The name stays in the field to be corrected.
      self.nameError(name.startsWith("__") ? "reserved" : null);
      if (self.nameRefused()) return;

      // A new profile starts as a copy of what is enabled now. slice() so profiles don't share (and
      // mutate) the computed's array.
      self.findOrAdd(name, self.exts.enabled.pluck().slice());
      self.addName("");
    };

    self.remove = function(profile) {
      var isCurrent = (profile === self.currentProfile());
      if (confirm("Are you sure you want to remove this profile?")) {
        self.profiles.remove(profile);
        if (isCurrent) self.selectByIndex(0); // Select first one if removing the current.
      }
    };

    // The order of the list. Profiles are alphabetical until one is moved, with the arrows on the selected
    // profile or by dragging; Always On and Favorites stay above them. profiles.sortByName undoes it.
    var moveBy = function(step) {
      return function(profile) {
        self.profiles.move(profile, _(self.profiles.sortable()).indexOf(profile) + step);
      };
    };

    self.moveUp = moveBy(-1);
    self.moveDown = moveBy(1);

    // An arrow that has nowhere to go is marked as disabled rather than removed, so that it keeps the
    // keyboard focus when it has just moved the profile to the top or the bottom.
    self.atTop = ko.pureComputed(function() {
      return self.currentProfile() === _(self.profiles.sortable()).first();
    });

    self.atBottom = ko.pureComputed(function() {
      return self.currentProfile() === _(self.profiles.sortable()).last();
    });

    // Dragging: the list is reordered while the pointer passes over the other profiles, so it always
    // shows what a drop will keep. The whole sidebar takes the drop, so that overshooting the list
    // still counts. A drag that ends anywhere else, or with Escape, puts the profile back.
    var dragged = null; // the profile being dragged
    var cameFrom = null; // its place in the list when the drag started; null once dropped
    self.draggedName = ko.observable(null);

    self.dragStart = function(profile, e) {
      dragged = profile;
      cameFrom = _(self.profiles.sortable()).indexOf(profile);
      e.dataTransfer.effectAllowed = "move";
      // Dim the row only after Chrome has taken the picture of it that follows the pointer.
      _.defer(function() {
        if (dragged) self.draggedName(dragged.name());
      });
      return true; // or Knockout cancels the drag
    };

    self.dragOver = function(profile) {
      if (dragged && profile !== dragged) {
        self.profiles.move(dragged, _(self.profiles.sortable()).indexOf(profile));
      }
      return true; // the sidebar decides whether this can be dropped here
    };

    // Returning true refuses the drop: something else is being dragged over the page (a file, a link).
    self.dragOverSidebar = function() {
      return !dragged;
    };

    self.dropOnSidebar = function() {
      cameFrom = null;
    };

    self.dragEnd = function() {
      if (dragged && cameFrom !== null) self.profiles.move(dragged, cameFrom);
      dragged = cameFrom = null;
      self.draggedName(null);
    };

    // Read the stored profiles again after a failed load. Unsaved changes on the page are dropped.
    self.retry = function() {
      self.saveError(null);
      self.currentProfile(undefined);
      self.profiles.reload();
    };

    self.save = function() {
      // After a failed load, saving replaces whatever couldn't be loaded: only if the user says so.
      var overwrite = self.loadFailed();
      if (overwrite && !confirm("Your stored profiles couldn't be loaded.\n\n" +
          "Saving will replace them with the profiles on this page, and they can't be recovered. Save anyway?")) {
        return;
      }
      self.profiles.save(function(error) {
        self.saveError(error);
        if (error) return;
        self.lastSaved(stored());
        fadeOutMessage("save-result");
      }, overwrite);
    };

    self.close = function() { window.close(); };

    self.toggleAll = function() {
      self.currentProfile().items(self.exts.extensions.pluck().slice());
    };

    self.toggleNone = function() {
      if (self.currentProfile()) self.currentProfile().items([]);
    };
  };

  vm = new ProfilesViewModel();

  // Leaving with unsaved edits (the Options link, Close, closing the tab): Chrome asks first.
  window.addEventListener("beforeunload", function(e) {
    if (!vm.dirty()) return;
    e.preventDefault();
    e.returnValue = "";
  });

  ko.bindingProvider.instance = new ko.secureBindingsProvider({});
  ko.applyBindings(vm, document.getElementById('messages'));
  ko.applyBindings(vm, document.getElementById('profiles'));
});
