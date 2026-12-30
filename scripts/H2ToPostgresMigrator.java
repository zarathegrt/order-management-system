import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.sql.Types;

/**
 * Standalone, idempotent migrator that copies existing users, orders, and order_events
 * from the local H2 file database into PostgreSQL without deleting or overwriting data.
 */
public class H2ToPostgresMigrator {

    public static void main(String[] args) throws Exception {
        if (args.length < 4) {
            System.err.println("Usage: H2ToPostgresMigrator <h2Url> <pgUrl> <pgUser> <pgPassword>");
            System.exit(1);
        }

        String h2Url = args[0];
        String pgUrl = args[1];
        String pgUser = args[2];
        String pgPass = args[3];

        try (Connection h2 = DriverManager.getConnection(h2Url, "sa", "");
             Connection pg = DriverManager.getConnection(pgUrl, pgUser, pgPass)) {

            pg.setAutoCommit(false);
            try {
                int usersMigrated = migrateUsers(h2, pg);
                int ordersMigrated = migrateOrders(h2, pg);
                int eventsMigrated = migrateOrderEvents(h2, pg);

                resetSequence(pg, "users", "id");
                resetSequence(pg, "orders", "id");
                resetSequence(pg, "order_events", "id");

                pg.commit();

                System.out.printf("Migrated rows -> users: %d, orders: %d, order_events: %d%n",
                        usersMigrated, ordersMigrated, eventsMigrated);

                verifyCounts(h2, pg, "users");
                verifyCounts(h2, pg, "orders");
                verifyCounts(h2, pg, "order_events");
            } catch (Exception ex) {
                pg.rollback();
                throw ex;
            }
        }
    }

    private static int migrateUsers(Connection h2, Connection pg) throws SQLException {
        String select = "SELECT id, name, username, email, password, role, provider, provider_id, created_at FROM users ORDER BY id";
        String insert = """
                INSERT INTO users (id, name, username, email, password, role, provider, provider_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO NOTHING
                """;
        int count = 0;
        try (Statement st = h2.createStatement();
             ResultSet rs = st.executeQuery(select);
             PreparedStatement ps = pg.prepareStatement(insert)) {
            while (rs.next()) {
                ps.setLong(1, rs.getLong("id"));
                ps.setString(2, rs.getString("name"));
                ps.setString(3, rs.getString("username"));
                ps.setString(4, rs.getString("email"));
                ps.setString(5, rs.getString("password"));
                ps.setString(6, rs.getString("role"));
                ps.setString(7, rs.getString("provider"));
                ps.setString(8, rs.getString("provider_id"));
                ps.setTimestamp(9, rs.getTimestamp("created_at"));
                count += ps.executeUpdate();
            }
        }
        return count;
    }

    private static int migrateOrders(Connection h2, Connection pg) throws SQLException {
        String select = """
                SELECT id, product, quantity, producer_id, status, idempotency_key,
                       kafka_topic, kafka_partition, kafka_offset, kafka_error, created_at, updated_at
                FROM orders ORDER BY id
                """;
        String insert = """
                INSERT INTO orders (id, product, quantity, producer_id, status, idempotency_key,
                                    kafka_topic, kafka_partition, kafka_offset, kafka_error, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO NOTHING
                """;
        int count = 0;
        try (Statement st = h2.createStatement();
             ResultSet rs = st.executeQuery(select);
             PreparedStatement ps = pg.prepareStatement(insert)) {
            while (rs.next()) {
                ps.setLong(1, rs.getLong("id"));
                ps.setString(2, rs.getString("product"));
                ps.setInt(3, rs.getInt("quantity"));
                ps.setLong(4, rs.getLong("producer_id"));
                ps.setString(5, rs.getString("status"));
                ps.setString(6, rs.getString("idempotency_key"));
                ps.setString(7, rs.getString("kafka_topic"));
                setNullableInt(ps, 8, rs.getObject("kafka_partition"));
                setNullableLong(ps, 9, rs.getObject("kafka_offset"));
                ps.setString(10, rs.getString("kafka_error"));
                ps.setTimestamp(11, rs.getTimestamp("created_at"));
                ps.setTimestamp(12, rs.getTimestamp("updated_at"));
                count += ps.executeUpdate();
            }
        }
        return count;
    }

    private static int migrateOrderEvents(Connection h2, Connection pg) throws SQLException {
        String select = """
                SELECT id, order_id, product, quantity, producer_id, producer_username, producer_name,
                       kafka_topic, kafka_partition, kafka_offset, message, payload_json, status,
                       error_message, processing_time_ms, received_at, processed_at
                FROM order_events ORDER BY id
                """;
        String insert = """
                INSERT INTO order_events (id, order_id, product, quantity, producer_id, producer_username, producer_name,
                                          kafka_topic, kafka_partition, kafka_offset, message, payload_json, status,
                                          error_message, processing_time_ms, received_at, processed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """;
        int count = 0;
        try (Statement st = h2.createStatement();
             ResultSet rs = st.executeQuery(select);
             PreparedStatement ps = pg.prepareStatement(insert)) {
            while (rs.next()) {
                ps.setLong(1, rs.getLong("id"));
                setNullableLong(ps, 2, rs.getObject("order_id"));
                ps.setString(3, rs.getString("product"));
                setNullableInt(ps, 4, rs.getObject("quantity"));
                setNullableLong(ps, 5, rs.getObject("producer_id"));
                ps.setString(6, rs.getString("producer_username"));
                ps.setString(7, rs.getString("producer_name"));
                ps.setString(8, rs.getString("kafka_topic"));
                ps.setInt(9, rs.getInt("kafka_partition"));
                ps.setLong(10, rs.getLong("kafka_offset"));
                ps.setString(11, rs.getString("message"));
                ps.setString(12, rs.getString("payload_json"));
                ps.setString(13, rs.getString("status"));
                ps.setString(14, rs.getString("error_message"));
                setNullableLong(ps, 15, rs.getObject("processing_time_ms"));
                ps.setTimestamp(16, rs.getTimestamp("received_at"));
                Timestamp processedAt = rs.getTimestamp("processed_at");
                if (processedAt != null) {
                    ps.setTimestamp(17, processedAt);
                } else {
                    ps.setNull(17, Types.TIMESTAMP_WITH_TIMEZONE);
                }
                count += ps.executeUpdate();
            }
        }
        return count;
    }

    private static void resetSequence(Connection pg, String table, String col) throws SQLException {
        String sql = "SELECT setval(pg_get_serial_sequence('" + table + "', '" + col + "'), "
                + "COALESCE((SELECT MAX(" + col + ") FROM " + table + "), 1), "
                + "(SELECT COUNT(*) > 0 FROM " + table + "))";
        try (Statement st = pg.createStatement()) {
            st.execute(sql);
        }
    }

    private static void verifyCounts(Connection h2, Connection pg, String table) throws SQLException {
        long h2Count = countRows(h2, table);
        long pgCount = countRows(pg, table);
        System.out.printf("Verification %-14s -> H2=%d, PostgreSQL=%d (%s)%n",
                table, h2Count, pgCount, pgCount >= h2Count ? "OK" : "MISMATCH");
    }

    private static long countRows(Connection conn, String table) throws SQLException {
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM " + table)) {
            return rs.next() ? rs.getLong(1) : 0L;
        }
    }

    private static void setNullableInt(PreparedStatement ps, int idx, Object val) throws SQLException {
        if (val == null) {
            ps.setNull(idx, Types.INTEGER);
        } else {
            ps.setInt(idx, ((Number) val).intValue());
        }
    }

    private static void setNullableLong(PreparedStatement ps, int idx, Object val) throws SQLException {
        if (val == null) {
            ps.setNull(idx, Types.BIGINT);
        } else {
            ps.setLong(idx, ((Number) val).longValue());
        }
    }
}
