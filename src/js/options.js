document.addEventListener("DOMContentLoaded", function() {
  var OptionsViewModel = function() {
    var self = this;
    self.options = new OptionsCollection();
    self.saveError = ko.observable(null); // the error from the last save, if it failed

    // Only to know whether there are apps: the options about them are hidden when there are none.
    self.exts = new ExtensionCollectionModel();
    self.hasApps = ko.pureComputed(function() {
      return self.exts.apps().length > 0;
    });

    // The options as they were last loaded or saved; null until then.
    var current = function() {
      return JSON.stringify(self.options.values());
    };
    self.lastSaved = ko.observable(null);
    self.options.loaded.subscribe(function(loaded) {
      if (loaded) self.lastSaved(current());
    });

    // There are changes that Save hasn't stored yet.
    self.dirty = ko.pureComputed(function() {
      return self.lastSaved() !== null && self.options.loaded() && current() !== self.lastSaved();
    });

    // Messages at the top of the page share one shape: a bold title, then a detail sentence.
    var chromeSaid = function(message) {
      return "Chrome reported: “" + message + "”.";
    };

    self.loadFailed = ko.pureComputed(function() {
      return !!self.options.loadError();
    });

    self.loadErrorDetail = ko.pureComputed(function() {
      var message = self.options.loadError();
      return message ? chromeSaid(message) + " This is usually temporary." : "";
    });

    self.saveErrorDetail = ko.pureComputed(function() {
      var error = self.saveError();
      if (!error) return "";
      if (error.reason === "loading") return "They are still loading. Nothing was changed.";
      if (error.reason === "notLoaded") return "They couldn't be loaded, and saving would replace them. Nothing was changed.";
      return chromeSaid(error.message) + " Nothing was changed, so you can try again.";
    });

    self.anyMessage = ko.pureComputed(function() {
      return self.loadFailed() || !!self.saveError();
    });

    // Read the stored options again after a failed load. Unsaved changes on the page are dropped.
    self.retry = function() {
      self.saveError(null);
      self.options.reload();
    };

    self.save = function() {
      // After a failed load the page shows the defaults, and saving replaces the stored options with
      // what is on the page: only if the user says so.
      var overwrite = self.loadFailed();
      if (overwrite && !confirm("Your stored options couldn't be loaded.\n\n" +
          "Saving will replace them with the options on this page. Save anyway?")) {
        return;
      }
      self.options.save(function(error) {
        self.saveError(error);
        if (error) return;
        self.lastSaved(current());
        fadeOutMessage("save-result");
      }, overwrite);
    };

    self.close = function() { window.close(); };
  };

  vm = new OptionsViewModel();

  // Leaving with unsaved changes (the Profiles link, Close, closing the tab): Chrome asks first.
  window.addEventListener("beforeunload", function(e) {
    if (!vm.dirty()) return;
    e.preventDefault();
    e.returnValue = "";
  });

  ko.bindingProvider.instance = new ko.secureBindingsProvider({});
  ko.applyBindings(vm, document.getElementById('messages'));
  ko.applyBindings(vm, document.getElementById('options'));
});
