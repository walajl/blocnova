const warn = console.warn.bind(console);

console.warn = (...args) => {
  const message = String(args[0] ?? '');
  if (message.includes("ExpoModulesCoreJSLogger")) {
    return;
  }
  warn(...args);
};
