module.exports = {
    apps: [
        {
            name: "witcher3-translator",
            script: "npm",
            args: "run translate",
            cwd: "./", // Jalankan dari direktori saat ini
            instances: 1,
            autorestart: true,
            watch: false, // Jangan restart otomatis saat file berubah (karena ini produksi)
            max_memory_restart: "1G", // Restart jika memori tembus 1GB
            env: {
                NODE_ENV: "production",
            },
            // Format log waktu
            log_date_format: "YYYY-MM-DD HH:mm:ss Z",
            // Lokasi Log (Opsional, defaultnya sudah ada di folder .pm2)
            error_file: "./logs/pm2-error.log",
            out_file: "./logs/pm2-out.log",
            merge_logs: true,
        },
    ],
};
