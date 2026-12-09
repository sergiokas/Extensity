document.addEventListener("DOMContentLoaded", function() {
  var OptionsViewModel = function() {
    var self = this;
    self.options = new OptionsCollection();
    self.saveError = ko.observable(null); // the error from the last save, if it failed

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
        if (!error) fadeOutMessage("save-result");
      }, overwrite);
    };

    self.close = function() { window.close(); };
  };

  vm = new OptionsViewModel();

  ko.bindingProvider.instance = new ko.secureBindingsProvider({});
  ko.applyBindings(vm, document.getElementById('messages'));
  ko.applyBindings(vm, document.getElementById('options'));
});
