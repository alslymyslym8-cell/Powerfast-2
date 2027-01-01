// Production entry point for `npm start`.
// Sets NODE_ENV here instead of inline in the npm script so it also works in Windows cmd,
// then registers the tsx loader, which resolves the extensionless TypeScript imports
// that plain `node server.ts` cannot (ERR_MODULE_NOT_FOUND).
process.env.NODE_ENV = 'production';
await import('tsx');
await import('../server.ts');
