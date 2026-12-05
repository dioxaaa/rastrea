import dotenv from 'dotenv';
dotenv.config({ override: true });
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer as createViteServer } from 'vite';

const PY_PORT = Number(process.env.PYTHON_BACKEND_PORT || 8765);
const PY_HOST = '127.0.0.1';

let pyProc: ChildProcess | null = null;

function startPythonBackend(): ChildProcess {
  const pythonCommand = process.platform === 'win32' ? 'python' : 'python3';
  const child = spawn(
    pythonCommand,
    ['-m', 'python_backend.server', '--api-only', '--host', PY_HOST, '--port', String(PY_PORT)],
    {
      cwd: process.cwd(),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  child.stdout?.on('data', (chunk) => process.stdout.write(`[python] ${chunk}`));
  child.stderr?.on('data', (chunk) => process.stderr.write(`[python] ${chunk}`));
  return child;
}

async function waitForPythonReady(timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const ok = await new Promise<boolean>((resolve) => {
        const req = http.get(
          { host: PY_HOST, port: PY_PORT, path: '/api/health', timeout: 1000 },
          (res) => {
            res.resume();
            resolve(res.statusCode === 200);
          }
        );
        req.on('error', () => resolve(false));
        req.on('timeout', () => {
          req.destroy();
          resolve(false);
        });
      });
      if (ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Python backend did not become ready on ${PY_HOST}:${PY_PORT} within ${timeoutMs}ms`);
}

function proxyToPython(req: Request, res: Response): void {
  const bodyBuf =
    req.method !== 'GET' && req.method !== 'HEAD' && req.body && Object.keys(req.body).length > 0
      ? Buffer.from(JSON.stringify(req.body), 'utf8')
      : null;

  const headers: Record<string, string | number> = {
    'x-forwarded-for': req.ip || '127.0.0.1',
  };
  if (req.headers['accept']) headers['accept'] = String(req.headers['accept']);
  if (bodyBuf) {
    headers['content-type'] = 'application/json';
    headers['content-length'] = bodyBuf.length;
  }

  const proxyReq = http.request(
    {
      host: PY_HOST,
      port: PY_PORT,
      path: req.originalUrl,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.status(proxyRes.statusCode || 502);
      for (const [k, v] of Object.entries(proxyRes.headers)) {
        if (v !== undefined && k.toLowerCase() !== 'transfer-encoding') {
          res.setHeader(k, v);
        }
      }
      if ((proxyRes.headers['content-type'] || '').includes('text/event-stream')) {
        res.flushHeaders();
      }
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      const safeMsg = err.message.replace(/sk-sie-[A-Za-z0-9_-]{8,}/g, '[REDACTED_SECRET]');
      res.status(502).json({
        error: `Python backend unreachable: ${safeMsg}`,
        offlineHint: 'Browser offline cache remains available.',
      });
    }
  });

  res.on('close', () => {
    if (!res.writableEnded) {
      proxyReq.destroy();
    }
  });

  if (bodyBuf) {
    proxyReq.write(bodyBuf);
  }
  proxyReq.end();
}

async function startServer() {
  pyProc = startPythonBackend();
  const cleanup = () => {
    if (pyProc && !pyProc.killed) {
      pyProc.kill('SIGTERM');
    }
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('exit', cleanup);

  await waitForPythonReady();

  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT || 3000);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    next();
  });

  app.use(express.json({ limit: '30mb' }));
  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  // Proxy all /api requests (including SSE streams) to Python 3.11 backend
  app.use('/api', proxyToPython);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output missing');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`RASTREA host server on http://0.0.0.0:${PORT} -> Python 3.11 API backend on :${PY_PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  if (pyProc && !pyProc.killed) pyProc.kill('SIGTERM');
  process.exit(1);
});
