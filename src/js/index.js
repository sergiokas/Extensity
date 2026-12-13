document.addEventListener("DOMContentLoaded", function() {

  // True for a key pressed while an input method is putting text together (Japanese, Chinese, Korean
  // and others). Such a key belongs to the input method: Enter and the arrows pick one of its
  // suggestions, so the popup must not act on them.
  var composing = function(e) {
    return !!e.isComposing;
  };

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

    // The list of what to switch back on is only in memory, so it is gone once the popup closes: it
    // couldn't be saved, or the stored list couldn't be read and is left as it is.
    self.unsaved = ko.pureComputed(function() {
      return self.any() && !!(self.toggled.saveError() || self.toggled.loadError());
    });

    // For screen readers: the switch is on while nothing has been switched off.
    self.ariaChecked = ko.pureComputed(function() {
      return self.any() ? "false" : "true";
    });

    self.toggleStyle = ko.pureComputed(function() {
      return self.any() ? 'fa-toggle-off' : 'fa-toggle-on';
    });

    self.flip = function() {
      // Not until the extensions and the stored list of what was switched off are in (the popup shows
      // itself after a second without them). Before that the switch can't tell which way to go: it
      // would empty the stored list without switching anything back on, or switch everything off
      // without the list being saved.
      if (!self.exts.loaded() || !self.toggled.loaded()) return;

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
        // Leave Always On extensions enabled, if the option is set.
        var kept = self.opts.keepAlwaysOn() ? self.profiles.alwaysOn().items() : [];
        self.exts.enabled.disable(function(item) {
          return !_(kept).contains(item.id());
        });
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

    // Stays false until the platform is known, so apps that can't run are never shown. The platform is
    // only asked for when there are apps to show, which few users have.
    self.chromeOS = ko.observable(false);
    self.platformKnown = ko.observable(false);
    ko.when(self.exts.loaded, function() {
      if (!self.exts.apps().length) {
        self.platformKnown(true);
        return;
      }
      chrome.runtime.getPlatformInfo(function(info) {
        self.chromeOS(!!info && info.os === 'cros');
        self.platformKnown(true);
      });
    });

    // True once everything the popup shows has arrived: extensions, options, profiles and the platform.
    self.loaded = ko.pureComputed(function() {
      return self.exts.loaded() && self.opts.loaded() && self.platformKnown() &&
        self.profiles.state() !== "loading";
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
      // Looked up once, not for every extension.
      var favorites = self.profiles.favorites();
      return _(self.exts.extensions()).chain()
        .filter(favorites.contains)
        .filter(filterFn)
        .sortBy(nameSortFn)
        .sortBy(statusSortFn)
        .value();
    }).extend({countable: null});

    // Not while the list is still on its way: then there is nothing to show yet, which isn't the same.
    self.emptyItems = ko.pureComputed(function() {
      return self.exts.loaded() && self.listedApps.none() && self.listedExtensions.none();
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

    // Keyboard: Enter or Space on a focused row (or its options icon) does what a click does. A key
    // that is held down acts once, like a click: its repeats are swallowed.
    var onKey = function(action) {
      return function(item, e) {
        if (e.key !== "Enter" && e.key !== " ") return true; // other keys keep working
        e.stopPropagation(); // the options icon sits inside a row
        if (!e.repeat) action(item);
        return false;
      };
    };
    // Enter in the search box acts on the match when the search has narrowed the list down to one.
    self.searchKey = function(data, e) {
      if (e.key !== "Enter" || composing(e)) return true; // typing keeps working
      var matches = self.listedExtensions().concat(self.listedApps());
      if (!e.repeat && self.search.q() && matches.length === 1) self.activate(matches[0]);
      return false;
    };

    self.activateKey = onKey(self.activate);
    self.setProfileKey = onKey(self.setProfile);
    self.launchOptionsKey = onKey(self.launchOptions);
  };

  _.defer(function() {
    vm = new ExtensityViewModel();
    ko.bindingProvider.instance = new ko.secureBindingsProvider({});

    // Render once, when the data is in, so the popup doesn't show an empty list first and then change
    // size as each answer arrives. The list stays hidden until then (body.loading in index.css).
    var bound = false;
    var bind = function() {
      if (bound) return;
      bound = true;
      ko.applyBindings(vm, document.body);
      document.body.className = "";
    };
    ko.when(vm.loaded, bind);
    // Don't leave the popup empty if an answer never comes: show what there is.
    window.setTimeout(bind, 1000);
  });

  // Arrow keys move through the rows: down from the search box into the list, up from the first row
  // back to the search box.
  document.addEventListener("keydown", function(e) {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || composing(e)) return;
    var down = e.key === "ArrowDown";
    var search = document.querySelector("#search input");
    var rows = _(document.querySelectorAll("#content li")).filter(function(li) { return li.offsetParent !== null; });
    var focused = document.activeElement;
    var at = rows.indexOf(focused && focused.closest ? focused.closest("#content li") : null);

    var target;
    if (focused === search) {
      target = down ? rows[0] : null;
    } else if (at !== -1) {
      target = down ? rows[at + 1] : (at === 0 ? search : rows[at - 1]);
    }
    if (target) {
      target.focus();
      e.preventDefault();
    }
  });

  // Workaround for Chrome bug https://bugs.chromium.org/p/chromium/issues/detail?id=307912
  window.setTimeout(function() { document.getElementById('workaround-307912').style.display = 'block'; }, 0);
});
