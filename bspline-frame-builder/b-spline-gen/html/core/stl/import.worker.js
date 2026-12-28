/**
 * stl/import.worker.js -- MESH-WORKER (2026-12-27): the Mesh import's Web Worker (a module worker). It only wires the one handler
 * (core/stl/import-pipeline.js handleMeshImportMessage) to the worker's messages; core/stl/import-client.js starts it.
 */
import { handleMeshImportMessage } from './import-pipeline.js';

self.onmessage = (e) => handleMeshImportMessage(e.data, (msg, transfer) => self.postMessage(msg, transfer || []));
