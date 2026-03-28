module.exports = {
  sourceDir: ".",
  artifactsDir: "web-ext-artifacts",
  ignoreFiles: [
    ".git/**",
    "node_modules/**",
    "web-ext-artifacts/**",
    "dist/**"
  ],
  run: {
    startUrl: ["https://www.youtube.com/playlist?list=WL"]
  }
};
