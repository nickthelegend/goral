#!/usr/bin/env -S npx tsx
/* stdio entry: GORAL_URL=http://127.0.0.1:8780 tsx packages/mcp/src/main.ts  (Copyright (c) 2026 Nivesh Gajengi. MIT License.) */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcp } from './server.ts';
await createMcp().connect(new StdioServerTransport());
