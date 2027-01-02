// happy-dom holds a MutationObserver's callback only through a WeakRef (mutation-observer/MutationObserverListener.js), so an
// observer went silent after any garbage collection, its page unchanged: tests whose app code follows an observer (the ESP
// panel's "the 2D editor opened") failed at random on a busy PC. A browser keeps the callback while the observer watches; so
// does this: the callback is held by the listener itself, which goes with its node or its disconnect().
const proto = globalThis.Node?.prototype;
const key = proto && Object.getOwnPropertySymbols(proto).find((s) => s.description === 'observeMutations');
if (key && !proto[key].keeps) {
  const observe = proto[key];
  proto[key] = function (listener) {
    listener.kept ??= listener.callback.deref();
    return observe.call(this, listener);
  };
  proto[key].keeps = true;
}
