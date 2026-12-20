#include <stdio.h>

__attribute__((constructor)) static void unbuffer_stdout(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
}
