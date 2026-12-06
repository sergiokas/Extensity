document.addEventListener("DOMContentLoaded", function() {

  var ProfilesViewModel = function() {
    var self = this;

    self.exts = new ExtensionCollectionModel();
    self.profiles = new ProfileCollectionModel();
    self.currentProfile = ko.observable();
    self.addName = ko.observable("");

    self.currentName = ko.pureComputed(function() {
      return self.currentProfile() ? self.currentProfile().name() : null;
    });

    self.editable = ko.computed(function() {
      return self.currentProfile() || false;
    });

    self.select = function(data) {
      self.currentProfile(data);
    };

    self.selectAlwaysOn = function() {
      self.selectReserved("always_on");
    };

    self.selectFavorites = function() {
      self.selectReserved("favorites");
    };

    self.selectReserved = function(name) {
      self.addName("__" + name);
      self.add();
    };

    self.selectByIndex = function(idx) {
      self.currentProfile(self.profiles.items()[idx]);
    };

    self.add = function() {
      var name = self.addName();
      if (!name) return;

      var p = self.profiles.find(name);
      if (p) {
        self.currentProfile(p);
      } else {
        // slice() so profiles don't share (and mutate) the computed's array.
        self.profiles.add(name, self.exts.enabled.pluck().slice());
        self.selectByIndex(self.profiles.items().length - 1);
      }
      self.addName("");
    };

    self.remove = function(profile) {
      var isCurrent = (profile === self.currentProfile());
      if (confirm("Are you sure you want to remove this profile?")) {
        self.profiles.remove(profile);
        if (isCurrent) self.selectByIndex(0); // Select first one if removing the current.
      }
    };

    self.save = function() {
      self.profiles.save(function() {
        fadeOutMessage("save-result");
      });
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

  ko.bindingProvider.instance = new ko.secureBindingsProvider({});
  ko.applyBindings(vm, document.getElementById('profiles'));
});
