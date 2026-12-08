/** Public OAuth application settings. A browser app must never have a client secret. */
export const gitlabConfig = {
  url: "https://git.bam.de",
  projectPath: "eboydas/mermantics-db",
  clientId: "24ab146b00122154499eef598d61c3f5f75660e13df9ba2d269a4650105eed0a",
  redirectUri: import.meta.env.DEV
    ? "http://localhost:5173/"
    : "https://bamresearch.github.io/mermantics/",
};
