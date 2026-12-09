import { buildApp } from './app.ts';
import { migrate } from './db.ts';
import { seed } from './seed.ts';

await migrate();
await seed();
const app = await buildApp();
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 3000) });
console.log(`Catraca em http://localhost:${process.env.PORT ?? 3000}`);
