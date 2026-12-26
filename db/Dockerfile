# syntax=docker/dockerfile:1
FROM mysql:8.0

COPY my.cnf /etc/mysql/conf.d/expense-tracker.cnf
COPY init.sql /docker-entrypoint-initdb.d/01-init.sql

EXPOSE 3306

HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
    CMD mysqladmin ping -h 127.0.0.1 -uroot -p"${MYSQL_ROOT_PASSWORD}" --silent || exit 1