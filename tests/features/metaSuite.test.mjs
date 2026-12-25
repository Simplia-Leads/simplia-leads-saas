// Agrupa las pruebas de Meta en una sola entrada de `test:features`: el script ya roza el limite de
// 8191 caracteres de la linea de comandos de Windows («The command line is too long»), y una
// prueba nueva lo pasaba. Cada archivo corre al importarse y deja su propio `process.exitCode`.
await import("./metaGraphVersionParity.test.mjs");
await import("./metaAdAccountDatasets.test.mjs");
await import("./metaTokenScopes.test.mjs");
await import("./metaCapiAdvancedGate.test.mjs");
await import("./metaAdClickPicker.test.mjs");
await import("./campaignFromReferral.test.mjs");
await import("./metaCapiSaleServer.test.mjs");
