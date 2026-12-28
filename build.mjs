import {cp, mkdir} from 'node:fs/promises';
await mkdir('dist', {recursive:true});
for (const name of ['server.mjs', 'bench-server.mjs', 'portal.mjs', 'sharing.mjs', 'public']) await cp(name, 'dist/' + name, {recursive:true});
