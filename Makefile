# Primitive makefile for including just required files in the distribution:
# copies FILES and DIRS from the extension source (SRC) into DIST, minifies, zips.
# Tools (uglify-js, sass) come from node_modules/.bin after `npm ci`, falling
# back to globally installed ones.
export PATH := $(CURDIR)/node_modules/.bin:$(PATH)

SRC=src
FILES=index.html options.html profiles.html manifest.json
DIRS=images styles js fonts
DIST=dist
JS=engine.js index.js options.js profiles.js migration.js
CSS=index.css options.css normalize.css
JSMIN=uglifyjs --compress --mangle
CSSMIN=sass --stdin --style=compressed

.PHONY: dist copy minify pack clean

dist: clean copy minify pack

copy:
	@echo "### Copying files"
	cp -R $(addprefix $(SRC)/,$(DIRS) $(FILES)) $(DIST)

minify: $(JS) $(CSS)
	@echo "### Minification complete"

%.js:
	cat $(DIST)/js/$@ | $(JSMIN) > $(DIST)/js/$@.minify
	mv $(DIST)/js/$@.minify $(DIST)/js/$@

%.css:
	cat $(DIST)/styles/$@ | $(CSSMIN) > $(DIST)/styles/$@.minify
	mv $(DIST)/styles/$@.minify $(DIST)/styles/$@

pack:
	@echo "### Packing..."
	find $(DIST) -name '.DS_Store' -delete
	cd $(DIST); zip -r dist.zip *

clean:
	rm -rf $(DIST)
	mkdir $(DIST)
