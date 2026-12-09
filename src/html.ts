import type { User } from './auth.ts';

export const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function page(title: string, body: string, user: User | null): string {
  const nav = user
    ? `<span>${esc(user.name)}</span>
       ${user.role === 'organizer' ? '<a href="/org">Meus eventos</a>' : '<a href="/me/tickets">Meus ingressos</a>'}
       <form method="post" action="/logout" style="display:inline"><button>Sair</button></form>`
    : '<a href="/login">Entrar</a> <a href="/signup">Criar conta</a>';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)} · Catraca</title>
<style>body{font-family:sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem}nav{display:flex;gap:1rem;align-items:center;margin-bottom:1.5rem}
.msg{padding:.6rem;background:#eef;border:1px solid #99c;margin:1rem 0}.err{padding:.6rem;background:#fee;border:1px solid #c99;margin:1rem 0}
table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.3rem .6rem}label{display:block;margin:.4rem 0}</style></head>
<body><nav><a href="/"><b>Catraca</b></a>${nav}</nav><h1>${esc(title)}</h1>${body}</body></html>`;
}

export const msg = (text?: string) => (text ? `<p class="msg" id="msg">${esc(text)}</p>` : '');
export const err = (text?: string) => (text ? `<p class="err" id="err">${esc(text)}</p>` : '');
