# WebAssembly build: GEOS + PROJ + libspatialite linked into wa-sqlite (Emscripten).
#
# Prerequisites: emcc/em++/emcmake/emmake/emar, cmake, make, python3, curl, openssl,
# and a native `sqlite3` CLI on PATH (PROJ uses it while building proj.db).
#
# Targets:
#   make wasm-spatialite       — all three variants (sync, async, JSPI)
#   make wasm-spatialite-sync  — dist/wa-sqlite.mjs + .wasm copied to ./dist/
#   make wasm-geos / wasm-proj / wasm-libspatialite — intermediate installs under build/wasm/
#
# After loading the module, call the exported C function `core_init` (see src/spatialite_init.c)
# once so SpatiaLite registers via sqlite3_auto_extension.
#
# Notes: emconfigure clears PKG_CONFIG_PATH; this Makefile sets EM_PKG_CONFIG_PATH for sqlite3.pc.
# The libspatialite submodule may ship non-executable autotools scripts and a stale gaiaconfig.h;
# we chmod +x helpers and overwrite gaiaconfig.h from the configure output before compiling.

ROOT := $(abspath .)
JOBS ?= 4
EMCC ?= emcc
EMAR ?= emar
EMCMAKE ?= emcmake
EMMAKE ?= emmake

WA_SQLITE := $(ROOT)/vendor/wa-sqlite
# Keep in sync with vendor/wa-sqlite/Makefile SQLITE_VERSION
SQLITE_VERSION := version-3.50.1

WASM_PREFIX := $(ROOT)/build/wasm
SQLITE_SRCDIR := $(WA_SQLITE)/deps/$(SQLITE_VERSION)
SQLITE_PC := $(WASM_PREFIX)/lib/pkgconfig/sqlite3.pc
LIB_SQLITE_WASM := $(WASM_PREFIX)/lib/libsqlite3.a

GEOS_BUILD := $(ROOT)/build/geos
PROJ_BUILD := $(ROOT)/build/proj
LS_BUILD := $(ROOT)/build/libspatialite

.PHONY: all
all: wasm-spatialite

.PHONY: wasm-spatialite
wasm-spatialite: wasm-spatialite-sync wasm-spatialite-async wasm-spatialite-jspi

# Staged C source on a vpath expected by vendor/wa-sqlite/Makefile
$(ROOT)/build/staging/spatialite_init.c: $(ROOT)/src/spatialite_init.c
	mkdir -p $(ROOT)/build/staging
	cp $< $@

$(ROOT)/build/exported_functions.merged.json: $(WA_SQLITE)/src/exported_functions.json $(ROOT)/src/exported_functions_spatialite.json
	mkdir -p $(ROOT)/build
	cd $(ROOT) && python3 -c 'import json; a=json.load(open("vendor/wa-sqlite/src/exported_functions.json")); b=json.load(open("src/exported_functions_spatialite.json")); json.dump(a+b, open("build/exported_functions.merged.json","w"), indent=2)'

.PHONY: wa-sqlite-sqlite3
wa-sqlite-sqlite3: $(SQLITE_SRCDIR)/sqlite3.c

$(SQLITE_SRCDIR)/sqlite3.c:
	$(MAKE) -C $(WA_SQLITE) deps/$(SQLITE_VERSION)/sqlite3.c

$(WASM_PREFIX)/lib/pkgconfig:
	mkdir -p $@

$(SQLITE_PC): $(WASM_PREFIX)/lib/pkgconfig wa-sqlite-sqlite3
	printf '%s\n' \
	  'prefix=$(WASM_PREFIX)' \
	  'exec_prefix=$${prefix}' \
	  'libdir=$${prefix}/lib' \
	  'includedir=$(SQLITE_SRCDIR)' \
	  '' \
	  'Name: SQLite' \
	  'Version: 3.50.1' \
	  'Description: SQLite amalgamation (wa-sqlite)' \
	  'Libs: -L$${libdir} -lsqlite3' \
	  'Cflags: -I$${includedir}' > $@

$(LIB_SQLITE_WASM): wa-sqlite-sqlite3 | $(WASM_PREFIX)/lib/pkgconfig
	mkdir -p $(ROOT)/build/sqlite3-wasm
	$(EMCC) -O2 -c -o $(ROOT)/build/sqlite3-wasm/sqlite3.o \
	  $(SQLITE_SRCDIR)/sqlite3.c \
	  -I$(SQLITE_SRCDIR) \
	  -DSQLITE_THREADSAFE=0
	$(EMAR) rcs $@ $(ROOT)/build/sqlite3-wasm/sqlite3.o

$(WASM_PREFIX)/lib/libgeos_c.a:
	mkdir -p $(GEOS_BUILD) $(WASM_PREFIX)
	cd $(GEOS_BUILD) && $(EMCMAKE) cmake $(ROOT)/vendor/geos \
	  -DCMAKE_BUILD_TYPE=Release \
	  -DCMAKE_INSTALL_PREFIX=$(WASM_PREFIX) \
	  -DBUILD_SHARED_LIBS=OFF \
	  -DGEOS_BUILD_DEVELOPER=OFF \
	  -DBUILD_TESTING=OFF \
	  -DBUILD_GEOSOP=OFF \
	  -DBUILD_DOCUMENTATION=OFF
	cd $(GEOS_BUILD) && cmake --build . -j$(JOBS) --target install

.PHONY: wasm-geos
wasm-geos: $(WASM_PREFIX)/lib/libgeos_c.a

# PROJ needs a host `sqlite3` executable to build proj.db (PATH); not bundled here.
$(WASM_PREFIX)/lib/libproj.a: $(LIB_SQLITE_WASM) $(SQLITE_PC)
	mkdir -p $(PROJ_BUILD) $(WASM_PREFIX)
	cd $(PROJ_BUILD) && $(EMCMAKE) cmake $(ROOT)/vendor/PROJ \
	  -DCMAKE_BUILD_TYPE=Release \
	  -DCMAKE_INSTALL_PREFIX=$(WASM_PREFIX) \
	  -DBUILD_SHARED_LIBS=OFF \
	  -DBUILD_TESTING=OFF \
	  -DBUILD_APPS=OFF \
	  -DENABLE_TIFF=OFF \
	  -DENABLE_CURL=OFF \
	  -DSQLite3_INCLUDE_DIR=$(SQLITE_SRCDIR) \
	  -DSQLite3_LIBRARY=$(LIB_SQLITE_WASM)
	cd $(PROJ_BUILD) && cmake --build . -j$(JOBS) --target install

.PHONY: wasm-proj
wasm-proj: $(WASM_PREFIX)/lib/libproj.a

# libspatialite: minimal feature set to avoid extra native/wasm deps (libxml2, freexl, iconv, …)
$(LS_BUILD)/Makefile: $(ROOT)/vendor/libspatialite/configure $(LIB_SQLITE_WASM) $(SQLITE_PC) $(WASM_PREFIX)/lib/libgeos_c.a $(WASM_PREFIX)/lib/libproj.a
	chmod +x $(ROOT)/vendor/libspatialite/install-sh $(ROOT)/vendor/libspatialite/missing \
	  $(ROOT)/vendor/libspatialite/config.guess $(ROOT)/vendor/libspatialite/config.sub \
	  $(ROOT)/vendor/libspatialite/depcomp 2>/dev/null || true
	mkdir -p $(LS_BUILD)
	cd $(LS_BUILD) && \
	  EM_PKG_CONFIG_PATH="$(WASM_PREFIX)/lib/pkgconfig" \
	  PATH="$(WASM_PREFIX)/bin:$(PATH)" \
	  CPPFLAGS="-I$(WASM_PREFIX)/include -I$(SQLITE_SRCDIR)" \
	  LDFLAGS="-L$(WASM_PREFIX)/lib -sUSE_ZLIB" \
	  CFLAGS="-O2 -sUSE_ZLIB" \
	  CXXFLAGS="-O2 -sUSE_ZLIB" \
	  emconfigure bash $(ROOT)/vendor/libspatialite/configure \
	    --prefix=$(WASM_PREFIX) \
	    --disable-dependency-tracking \
	    --disable-shared \
	    --enable-static \
	    --disable-examples \
	    --disable-libxml2 \
	    --disable-minizip \
	    --disable-rttopo \
	    --disable-gcp \
	    --disable-freexl \
	    --disable-iconv \
	    --disable-geopackage \
	    --with-geosconfig=$(WASM_PREFIX)/bin/geos-config
	cp -f $(LS_BUILD)/src/headers/spatialite/gaiaconfig.h \
	  $(ROOT)/vendor/libspatialite/src/headers/spatialite/gaiaconfig.h

$(WASM_PREFIX)/lib/libspatialite.a: $(LS_BUILD)/Makefile
	cd $(LS_BUILD) && $(EMMAKE) make -j$(JOBS)
	cd $(LS_BUILD) && $(EMMAKE) make install

.PHONY: wasm-libspatialite
wasm-libspatialite: $(WASM_PREFIX)/lib/libspatialite.a

# Order matters for GNU ld: Spatialite → GEOS C API → GEOS → PROJ, plus zlib port
WASM_EXTRA_LIBS := \
	-L$(WASM_PREFIX)/lib \
	-lspatialite -lgeos_c -lgeos -lproj \
	-sUSE_ZLIB

EXPORT_JSON := $(ROOT)/build/exported_functions.merged.json

.PHONY: wasm-spatialite-sync
wasm-spatialite-sync: $(ROOT)/build/staging/spatialite_init.c $(EXPORT_JSON) wasm-libspatialite
	$(MAKE) -C $(WA_SQLITE) dist/wa-sqlite.mjs \
	  CFILES_EXTRA=spatialite_init.c \
	  CFLAGS_EXTRA="-I$(WASM_PREFIX)/include" \
	  SQLITE_OMIT_LOAD_EXTENSION_DEFINE= \
	  EXPORTED_FUNCTIONS=$(EXPORT_JSON) \
	  WASM_EXTRA_LIBS="$(WASM_EXTRA_LIBS)"
	cp -f $(WA_SQLITE)/dist/wa-sqlite.mjs $(ROOT)/dist/
	cp -f $(WA_SQLITE)/dist/wa-sqlite.wasm $(ROOT)/dist/

.PHONY: wasm-spatialite-async
wasm-spatialite-async: $(ROOT)/build/staging/spatialite_init.c $(EXPORT_JSON) wasm-libspatialite
	$(MAKE) -C $(WA_SQLITE) dist/wa-sqlite-async.mjs \
	  CFILES_EXTRA=spatialite_init.c \
	  CFLAGS_EXTRA="-I$(WASM_PREFIX)/include" \
	  SQLITE_OMIT_LOAD_EXTENSION_DEFINE= \
	  EXPORTED_FUNCTIONS=$(EXPORT_JSON) \
	  WASM_EXTRA_LIBS="$(WASM_EXTRA_LIBS)"
	cp -f $(WA_SQLITE)/dist/wa-sqlite-async.mjs $(ROOT)/dist/
	cp -f $(WA_SQLITE)/dist/wa-sqlite-async.wasm $(ROOT)/dist/

.PHONY: wasm-spatialite-jspi
wasm-spatialite-jspi: $(ROOT)/build/staging/spatialite_init.c $(EXPORT_JSON) wasm-libspatialite
	$(MAKE) -C $(WA_SQLITE) dist/wa-sqlite-jspi.mjs \
	  CFILES_EXTRA=spatialite_init.c \
	  CFLAGS_EXTRA="-I$(WASM_PREFIX)/include" \
	  SQLITE_OMIT_LOAD_EXTENSION_DEFINE= \
	  EXPORTED_FUNCTIONS=$(EXPORT_JSON) \
	  WASM_EXTRA_LIBS="$(WASM_EXTRA_LIBS)"
	cp -f $(WA_SQLITE)/dist/wa-sqlite-jspi.mjs $(ROOT)/dist/
	cp -f $(WA_SQLITE)/dist/wa-sqlite-jspi.wasm $(ROOT)/dist/

$(ROOT)/dist:
	mkdir -p $(ROOT)/dist

wasm-spatialite-sync wasm-spatialite-async wasm-spatialite-jspi: | $(ROOT)/dist

.PHONY: clean-wasm
clean-wasm:
	rm -rf $(ROOT)/build/wasm $(ROOT)/build/geos $(ROOT)/build/proj $(ROOT)/build/libspatialite \
	  $(ROOT)/build/staging $(ROOT)/build/sqlite3-wasm $(ROOT)/build/exported_functions.merged.json

.PHONY: clean
clean: clean-wasm
