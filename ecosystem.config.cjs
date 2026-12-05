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
      min_uptime: '5s',
      restart_delay: 2000,
      max_restarts: 15,
      kill_timeout: 5000,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3011,
      },
    },
  ],
};
