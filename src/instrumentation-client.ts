import { config } from "zod";

// Under script-src without unsafe-eval even a caught JIT probe reports a
// policy violation. Set the interpreter before any client schema is used.
config({ jitless: true });
