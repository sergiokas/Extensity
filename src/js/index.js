document.addEventListener("DOMContentLoaded", function() {

  var SearchViewModel = function() {
    var self = this;

    self.q = ko.observable("");
  };

  var SwitchViewModel = function(exts, profiles, opts) {
    var self = this;

    self.exts = exts;
    self.profiles = profiles;
    self.opts = opts;
    self.toggled = ko.observableArray().extend({persistable: "toggled"});

    self.any = ko.computed(function() {
      return self.toggled().length > 0;
    });

    self.toggleStyle = ko.pureComputed(function() {
      return self.any() ? 'fa-toggle-off' : 'fa-toggle-on';
    });

    var disableFilterFn = function(item) {
      // Filter out Always On extensions when disabling, if option is set.
      if (!self.opts.keepAlwaysOn()) return true;
      return !_(self.profiles.alwaysOn().items()).contains(item.id());
    };

    self.flip = function() {
      if (self.any()) {
        // Re-enable
        _(self.toggled()).each(function(id) {
          // Extensions switched off earlier may have been uninstalled since.
          var ext = self.exts.find(id);
          if (ext) ext.enable();
        });
        self.toggled([]);
      } else {
        // Disable
        self.toggled(self.exts.enabled.pluck());
        self.exts.enabled.disable(disableFilterFn);
      }
    };
  };

  // Heart in the header: opens a bar under it to share, rate or tip. Closes on a second click, its
  // own close button, or once one of its links is followed.
  var SupportViewModel = function() {
    var self = this;

    self.open = ko.observable(false);

    self.expanded = ko.pureComputed(function() {
      return self.open() ? 'true' : 'false';
    });

    self.toggle = function() {
      self.open(!self.open());
    };

    // Lets the link open its page in a new tab.
    self.follow = function() {
      self.open(false);
      return true;
    };
  };

  var ExtensityViewModel = function() {
    var self = this;

    self.profiles = new ProfileCollectionModel();
    self.exts = new ExtensionCollectionModel();
    self.opts = new OptionsCollection();
    self.switch = new SwitchViewModel(self.exts, self.profiles, self.opts);
    self.search = new SearchViewModel();
    self.support = new SupportViewModel();
    self.activeProfile = ko.observable().extend({persistable: "activeProfile"});

    // Stays false until the platform is known, so apps that can't run are never shown.
    self.chromeOS = ko.observable(false);
    chrome.runtime.getPlatformInfo(function(info) {
      self.chromeOS(info.os === 'cros');
    });

    // Private helpers
    var closePopup = function() {
      window.close();
    };

    var openTab = function(url) {
      chrome.tabs.create({url: url});
      closePopup();
    };

    var filterFn = function(i) {
      // Filtering function for search box
      if (!self.opts.searchBox()) return true;
      if (!self.search.q()) return true;
      return i.name().toUpperCase().indexOf(self.search.q().toUpperCase()) !== -1;
    };

    var launchableFn = function(i) {
      // Chrome apps only run on ChromeOS. Elsewhere chrome.management.launchApp refuses them as
      // deprecated, so only hosted apps are kept, and those are opened in a tab.
      if (!i.isApp()) return true;
      if (self.chromeOS()) return true;
      return i.type === 'hosted_app' && !!i.appLaunchUrl;
    };

    var filterProfileFn = function(i) {
      if (!i.reserved()) return true;
      return self.opts.showReserved() && i.hasItems();
    };

    var filterFavoriteFn = function(i) {
      return self.profiles.favorites().contains(i);
    };

    var nameSortFn = function(i) {
      return i.name().toUpperCase();
    };

    var statusSortFn = function(i) {
      return self.opts.enabledFirst() && !i.status();
    };

    self.openChromeExtensions = function() {
      openTab("chrome://extensions");
    };

    self.launchApp = function(app) {
      if (!self.chromeOS()) {
        // Only hosted apps are listed here (see launchableFn); they are plain web pages.
        openTab(app.appLaunchUrl);
        return;
      }
      chrome.management.launchApp(app.id(), function() {
        // Without a callback, a refused launch is reported as an uncaught error.
        if (!chrome.runtime.lastError) closePopup();
      });
    };

    self.launchOptions = function(ext) {
      chrome.tabs.create({url: ext.optionsUrl(), active: true});
    };

    self.listedExtensions = ko.computed(function() {
      // Sorted/Filtered list of extensions
      return _(self.exts.extensions()).chain()
        .filter(filterFn)
        .sortBy(nameSortFn)
        .sortBy(statusSortFn)
        .value();
    }).extend({countable: null});

    self.listedApps = ko.computed(function() {
      // Filtered list of apps, already sorted by name
      return _(self.exts.apps()).chain().filter(launchableFn).filter(filterFn).value();
    }).extend({countable: null});

    self.listedItems = ko.computed(function() {
      // Filtered list of all items, already sorted by name
      return _(self.exts.items()).chain().filter(launchableFn).filter(filterFn).value();
    }).extend({countable: null});

    self.listedProfiles = ko.computed(function() {
      return _(self.profiles.items()).filter(filterProfileFn);
    }).extend({countable: null});

    self.listedFavorites = ko.computed(function() {
      return _(self.exts.extensions()).chain()
        .filter(filterFavoriteFn)
        .filter(filterFn)
        .sortBy(nameSortFn)
        .sortBy(statusSortFn)
        .value();
    }).extend({countable: null});

    self.emptyItems = ko.pureComputed(function() {
      return self.listedApps.none() && self.listedExtensions.none();
    });

    self.setProfile = function(p) {
      self.activeProfile(p.name());
      // Profile items, plus always-on items
      var ids = _.union(p.items(), self.profiles.alwaysOn().items());
      var toEnable = _.intersection(self.exts.disabled.pluck(), ids);
      var toDisable = _.difference(self.exts.enabled.pluck(), ids);
      _(toEnable).each(function(id) { self.exts.find(id).enable(); });
      _(toDisable).each(function(id) { self.exts.find(id).disable(); });
    };

    self.unsetProfile = function() {
      self.activeProfile(undefined);
    };

    self.toggleExtension = function(e) {
      e.toggle();
      self.unsetProfile();
    };

    // Click on a list item: apps launch, extensions toggle.
    self.activate = function(item) {
      if (item.isApp()) {
        self.launchApp(item);
      } else {
        self.toggleExtension(item);
      }
    };
  };

  _.defer(function() {
    vm = new ExtensityViewModel();
    ko.bindingProvider.instance = new ko.secureBindingsProvider({});
    ko.applyBindings(vm, document.body);
  });

  // Workaround for Chrome bug https://bugs.chromium.org/p/chromium/issues/detail?id=307912
  window.setTimeout(function() { document.getElementById('workaround-307912').style.display = 'block'; }, 0);
});
