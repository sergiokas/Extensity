// Background service worker: migrates pre-1.4.0 localStorage settings to Chrome Storage sync.

// localStorage only stores strings, so booleans come back as "true"/"false".
// http://stackoverflow.com/questions/3263161/cannot-set-boolean-values-in-localstorage
function boolean(value) {
  if (value === "true") {
    return true;
  } else if (value === "false") {
    return false;
  } else {
    return Boolean(value);
  }
}

// Boolean value from localStorage with a default
function b(idx, def) {
  return boolean(localStorage[idx] || def);
}

function migrateToChromeStorage() {
  chrome.storage.sync.get("migration", function(v) {
    // Only migrate if another migration hasn't been done in a different computer.
    if (v.migration) {
      console.log("Migration from localStorage already happened in another computer");
    } else {
      console.log("Migrate localStorage data to Chrome Storage Sync");

      // Toggled extensions aren't migrated: they're a temporary per-session value.
      var data = {
        dismissals:   JSON.parse(localStorage['dismissals'] || "[]"),
        profiles:     JSON.parse(localStorage['profiles'] || "{}"),
        showHeader:   b('showHeader'   , true),
        groupApps:    b('groupApps'    , true),
        appsFirst:    b('appsFirst'    , false),
        enabledFirst: b('enabledFirst' , false),
        searchBox:    b('searchBox'    , true),
        migration:    "1.4.0"
      };
      chrome.storage.sync.set(data, function() {
        // Remove localStorage settings when done.
        localStorage.removeItem('dismissals');
        localStorage.removeItem('profiles');
        localStorage.removeItem('toggled');
        localStorage.removeItem('showHeader');
        localStorage.removeItem('groupApps');
        localStorage.removeItem('appsFirst');
        localStorage.removeItem('enabledFirst');
        localStorage.removeItem('searchBox');
      });
    }
  });
}

chrome.runtime.onInstalled.addListener(function(details) {
  if (details.reason === 'update' && details.previousVersion < "1.4.0") {
    migrateToChromeStorage();
  }
});
