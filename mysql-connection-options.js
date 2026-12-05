
'use strict';

function mysqlConnectionOptions() {
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    connectTimeout: 6000,
    ssl: {
      rejectUnauthorized: true
    }
  };
}

module.exports = { mysqlConnectionOptions };
