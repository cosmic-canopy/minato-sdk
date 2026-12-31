// What minato.js gives page_web.kama. A slot is a number, and asking for a name again gives the same one.
#ifndef MINATO_WEB_H
#define MINATO_WEB_H
#include <stddef.h>
#include <stdint.h>

extern void minato_connect(void);
extern int32_t minato_live(void);
extern int32_t minato_slot(const char *name);
// What to show, if it changed since the last call: 0 nothing new, 1 the game's own art, 2 a picture, which the next three read.
extern int32_t minato_content(int32_t slot);
extern int32_t minato_picture_width(int32_t slot);
extern int32_t minato_picture_height(int32_t slot);
extern void minato_picture_read(int32_t slot, uint8_t *into, size_t n);
// What the player can open: 0 nothing, 1 a game, 2 a website.
extern int32_t minato_opens(int32_t slot);
// Its name's length in bytes. Writes the name when `n` has room for it.
extern int32_t minato_opens_name(int32_t slot, uint8_t *into, size_t n);
extern void minato_open(int32_t slot);
// Four corners of 3, the view's 16, the projection's 16, and how much is covered.
extern void minato_track(int32_t slot, const float *pose);

// 1 once the page has answered, or it is known that there is none.
extern int32_t minato_ready(void);
extern void minato_unlock(const char *achievement);
extern int32_t minato_unlocked(const char *achievement);
extern void minato_stat_add(const char *stat, double by);
extern void minato_stat_set(const char *stat, double value);
extern double minato_stat(const char *stat);
extern int32_t minato_score(const char *board, double score);
// The player's best, or NaN when there is none.
extern double minato_best(const char *board);
extern int32_t minato_save(const char *name, const char *value);
extern void minato_forget(const char *name);
// What was saved: its length in bytes, or -1 for nothing. Writes it when `n` has room for it.
extern int32_t minato_saved(const char *name, uint8_t *into, size_t n);

#endif
