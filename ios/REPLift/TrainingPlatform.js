(() => {
  const post = request => globalThis.webkit.messageHandlers.replift.postMessage(request);
  const watchers = new Map();
  let nextWatch = 0;

  globalThis.RepLiftIOS = Object.freeze({
    load: () => post({ op: "load" }),
    save: value => post({ op: "save", json: JSON.stringify(value) }),
    setKeepScreenAwake: enabled => post({ op: "awake", enabled }).catch(() => {}),
    export: (name, text) => post({ op: "export", name, text }),
    receive(type, value) {
      for (const watch of watchers.values()) {
        clearTimeout(watch.timeout);
        if (type === "position") watch.position(value);
        else watch.error(value);
      }
    },
    geolocation: {
      watchPosition(position, error, options = {}) {
        const id = ++nextWatch;
        const timeout = setTimeout(() => error({ code: 3, message: "位置情報の取得を待っています" }), options.timeout ?? 20000);
        watchers.set(id, { position, error, timeout });
        post({ op: "watch" }).catch(() => error({ code: 2 }));
        return id;
      },
      clearWatch(id) {
        clearTimeout(watchers.get(id)?.timeout);
        watchers.delete(id);
        if (!watchers.size) post({ op: "stop" }).catch(() => {});
      },
    },
  });
})();
