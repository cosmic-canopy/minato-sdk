// The browser's half of the Kama SDK. It hands everything to the JavaScript SDK, which the page loads:
//
//   var Module = { minato: import("minato") };
//
// A release build runs Closure over this file, so every name that the page or the JavaScript SDK also knows is quoted.
mergeInto(LibraryManager.library, {
  $MinatoPage: {
    minato: null,
    asked: false,
    slots: [],

    // Whether it is known by now if there is a page, and what the game asked for before that.
    ready: false,
    later: [],
    whenReady: function (call) { if (MinatoPage.ready) call(); else MinatoPage.later.push(call); },
    settle: function () {
      MinatoPage.ready = true;
      MinatoPage.later.splice(0).forEach(function (call) { call(); });
    },

    // The game's own art lives in the game. This stands for it.
    own: {},

    attach: function (entry) {
      entry.slot = MinatoPage.minato['slot'](entry.name, { 'art': MinatoPage.own });
      entry.slot['onContent'](function (image) {
        var own = image === MinatoPage.own;
        if (own && !entry.image) return;
        entry.image = own ? null : image;
        entry.news = own ? 1 : 2;
      });
    },
  },

  minato_connect__deps: ['$MinatoPage'],
  minato_connect: function () {
    if (MinatoPage.asked) return;
    MinatoPage.asked = true;
    Promise.resolve(Module['minato']).then(function (sdk) { return sdk && sdk['connect'](); }).then(function (minato) {
      MinatoPage.minato = minato || null;
      if (minato) MinatoPage.slots.forEach(MinatoPage.attach);
    }).catch(function (why) { err('minato: ' + why); }).then(MinatoPage.settle);      // without it every slot keeps the game's own art
  },

  minato_live__deps: ['$MinatoPage'],
  minato_live: function () { return MinatoPage.minato && MinatoPage.minato['live'] ? 1 : 0; },

  minato_slot__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_slot: function (name) {
    var wanted = UTF8ToString(name);
    var known = MinatoPage.slots.findIndex(function (entry) { return entry.name === wanted; });
    if (known >= 0) return known;
    var entry = { name: wanted, slot: null, image: null, news: 0 };
    MinatoPage.slots.push(entry);
    if (MinatoPage.minato) MinatoPage.attach(entry);
    return MinatoPage.slots.length - 1;
  },

  minato_content__deps: ['$MinatoPage'],
  minato_content: function (slot) {
    var entry = MinatoPage.slots[slot];
    var news = entry.news;
    entry.news = 0;
    return news;
  },
  minato_picture_width__deps: ['$MinatoPage'],
  minato_picture_width: function (slot) { return MinatoPage.slots[slot].image.width; },
  minato_picture_height__deps: ['$MinatoPage'],
  minato_picture_height: function (slot) { return MinatoPage.slots[slot].image.height; },
  minato_picture_read__deps: ['$MinatoPage'],
  minato_picture_read: function (slot, into, n) {
    var image = MinatoPage.slots[slot].image;
    var context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    context.drawImage(image, 0, 0);
    HEAPU8.set(context.getImageData(0, 0, image.width, image.height).data.subarray(0, n), into);
  },

  minato_opens__deps: ['$MinatoPage'],
  minato_opens: function (slot) {
    var entry = MinatoPage.slots[slot].slot;
    var opens = entry && entry['opens'];
    return opens ? (opens['to'] === 'game' ? 1 : 2) : 0;
  },
  minato_opens_name__deps: ['$MinatoPage', '$lengthBytesUTF8', '$stringToUTF8Array'],
  minato_opens_name: function (slot, into, n) {
    var entry = MinatoPage.slots[slot].slot;
    var opens = entry && entry['opens'];
    if (!opens) return 0;
    var size = lengthBytesUTF8(opens['name']);
    if (n > size) stringToUTF8Array(opens['name'], HEAPU8, into, n);      // it ends the text with a zero
    return size;
  },

  minato_open__deps: ['$MinatoPage'],
  minato_open: function (slot) {
    var entry = MinatoPage.slots[slot].slot;
    if (entry) entry['open']();
  },

  minato_track__deps: ['$MinatoPage'],
  minato_track: function (slot, pose) {
    var entry = MinatoPage.slots[slot].slot;
    if (!entry) return;
    var at = pose >> 2;
    var part = function (from, count) { return HEAPF32.subarray(at + from, at + from + count); };
    entry['track']({
      'corners': [part(0, 3), part(3, 3), part(6, 3), part(9, 3)],
      'view': part(12, 16), 'projection': part(28, 16), 'covered': HEAPF32[at + 44],
    });
  },

  // What the game says before the page has answered waits for it, and is dropped when there is no SDK at all.
  minato_ready__deps: ['$MinatoPage'],
  minato_ready: function () { return MinatoPage.ready ? 1 : 0; },
  minato_unlock__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_unlock: function (achievement) {
    var id = UTF8ToString(achievement);
    MinatoPage.whenReady(function () { if (MinatoPage.minato) MinatoPage.minato['achievements']['unlock'](id); });
  },
  minato_unlocked__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_unlocked: function (achievement) {
    return MinatoPage.minato && MinatoPage.minato['achievements']['isUnlocked'](UTF8ToString(achievement)) ? 1 : 0;
  },
  minato_stat_add__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_stat_add: function (stat, by) {
    var name = UTF8ToString(stat);
    MinatoPage.whenReady(function () { if (MinatoPage.minato) MinatoPage.minato['stats']['add'](name, by); });
  },
  minato_stat_set__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_stat_set: function (stat, value) {
    var name = UTF8ToString(stat);
    MinatoPage.whenReady(function () { if (MinatoPage.minato) MinatoPage.minato['stats']['set'](name, value); });
  },
  minato_stat__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_stat: function (stat) { return MinatoPage.minato ? MinatoPage.minato['stats']['get'](UTF8ToString(stat)) : 0; },
  minato_score__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_score: function (board, score) {
    var name = UTF8ToString(board);
    if (MinatoPage.minato) return MinatoPage.minato['scores']['submit'](name, score) ? 1 : 0;
    MinatoPage.whenReady(function () { if (MinatoPage.minato) MinatoPage.minato['scores']['submit'](name, score); });
    return 0;
  },
  minato_best__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_best: function (board) {
    var best = MinatoPage.minato && MinatoPage.minato['scores']['best'](UTF8ToString(board));
    return typeof best === 'number' ? best : NaN;
  },
  minato_save__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_save: function (name, value) {
    return MinatoPage.minato && MinatoPage.minato['save']['setItem'](UTF8ToString(name), UTF8ToString(value)) ? 1 : 0;
  },
  minato_forget__deps: ['$MinatoPage', '$UTF8ToString'],
  minato_forget: function (name) { if (MinatoPage.minato) MinatoPage.minato['save']['removeItem'](UTF8ToString(name)); },
  minato_saved__deps: ['$MinatoPage', '$UTF8ToString', '$lengthBytesUTF8', '$stringToUTF8Array'],
  minato_saved: function (name, into, n) {
    var text = MinatoPage.minato && MinatoPage.minato['save']['getItem'](UTF8ToString(name));
    if (typeof text !== 'string') return -1;
    var size = lengthBytesUTF8(text);
    if (n > size) stringToUTF8Array(text, HEAPU8, into, n);
    return size;
  },
});
