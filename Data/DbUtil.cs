namespace MiniMobile.Data;

/// <summary>
/// Tiện ích phân tích và chuyển đổi chuỗi kết nối PostgreSQL URI (Neon/Render/Supabase) sang định dạng Npgsql.
/// Đảm bảo ứng dụng vận hành thống nhất giữa PostgreSQL trên môi trường cloud và SQLite ở local/test.
/// </summary>
public static class DbUtil
{
    /// <summary>
    /// Kiểm tra chuỗi kết nối có phải định dạng PostgreSQL hay không.
    /// </summary>
    /// <param name="conn">Chuỗi kết nối đọc từ biến môi trường hoặc cấu hình.</param>
    /// <returns><c>true</c> nếu là PostgreSQL URI hoặc chuỗi chứa tham số <c>Host=</c>.</returns>
    public static bool IsPostgres(string? conn)
        => !string.IsNullOrWhiteSpace(conn)
           && (conn.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
               || conn.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)
               || conn.Contains("Host=", StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// Chuyển đổi URI <c>postgres://</c> hoặc <c>postgresql://</c> sang chuỗi kết nối chuẩn của Npgsql.
    /// Nếu chuỗi đã ở dạng key-value (<c>Host=...</c>) thì giữ nguyên.
    /// </summary>
    /// <param name="uri">Chuỗi URI hoặc connection string nguồn.</param>
    /// <returns>Chuỗi kết nối tương thích <c>NpgsqlDbContextOptionsBuilder</c>.</returns>
    public static string ToNpgsql(string uri)
    {
        if (uri.Contains("Host=", StringComparison.OrdinalIgnoreCase)) return uri;
        var u = new Uri(uri);
        var userInfo = u.UserInfo.Split(':', 2);
        var user = Uri.UnescapeDataString(userInfo[0]);
        var pass = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : "";
        var port = u.Port > 0 ? u.Port : 5432;
        var db = u.AbsolutePath.TrimStart('/');
        var ssl = uri.Contains("sslmode=disable", StringComparison.OrdinalIgnoreCase) ? "Disable" : "Require";
        return $"Host={u.Host};Port={port};Database={db};Username={user};Password={pass};SSL Mode={ssl};Trust Server Certificate=true";
    }
}
