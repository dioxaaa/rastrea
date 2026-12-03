import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { getDb } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { RepositoryService } from './server/services/repositoryService.ts';
import { IndexingService } from './server/services/indexingService.ts';
import { SIERetrievalService } from './server/services/sieRetrievalService.ts';
import { AuthorizationGraphService } from './server/services/authorizationGraphService.ts';

async function bootstrapDemoFixtures() {
  getDb();
  const repos = RepositoryService.ensureDemoFixturesRegistered();
  for (const repo of repos) {
    if (repo.indexingStatus === 'pending') {
      try {
        await IndexingService.indexRepository(repo.id);
        await SIERetrievalService.indexRepositorySymbols(repo.id);
        AuthorizationGraphService.buildGraph(repo.id);
      } catch (err) {
        console.error(`Failed initial fixture indexing for ${repo.id}:`, err);
      }
    }
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '30mb' }));

  // Mount API routes before Vite middleware
  app.use('/api', createApiRouter());

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  await bootstrapDemoFixtures();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RASTREA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
