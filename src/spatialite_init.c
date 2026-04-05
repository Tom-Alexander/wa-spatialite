// spatialite_init.c
#include <emscripten.h>
#include "sqlite3ext.h"
#include "spatialite.h"
SQLITE_EXTENSION_INIT1

int spatialite_sqlite_init(sqlite3 *db, char **err,
    const sqlite3_api_routines *api) {
  SQLITE_EXTENSION_INIT2(api);
  spatialite_init(0);  /* verbose=0 */
  return SQLITE_OK;
}

int EMSCRIPTEN_KEEPALIVE core_init(const char *dummy) {
  (void)dummy;
  return sqlite3_auto_extension(
    (void(*)(void)) spatialite_sqlite_init
  );
}
