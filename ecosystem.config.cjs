module.exports = {
  apps: [
    {
      name: 'velora',
      cwd: __dirname,
      script: './node_modules/tsx/dist/cli.mjs',
      args: 'server.ts',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3011,
      },
    },
  ],
};
