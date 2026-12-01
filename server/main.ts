// server/main.ts: the one wiring file of the server (SHAPE-4).
// TRANSITIONAL: until card 43 builds the real wiring, this starts the old flat
// server so the launchers already use the final entry point.
await import("../server.ts"); // transitional: removed by cards 43 and 45
