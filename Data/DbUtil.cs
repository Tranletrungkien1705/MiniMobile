namespace MiniMobile.Data;

/// <summary>
/// Tiện ích chuyển đổi chuỗi kết nối PostgreSQL URI (Neon/Render/Supabase) sang định dạng Npgsql.
/// </summary>
public static class DbUtil
{
    public static bool IsPostgres(string? conn)
        => !string.IsNullOrWhiteSpace(conn)
           && (conn.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
               || conn.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)
               || conn.Contains("Host=", StringComparison.OrdinalIgnoreCase));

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
