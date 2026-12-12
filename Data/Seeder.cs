using Microsoft.EntityFrameworkCore;
using MiniMobile.Models;

namespace MiniMobile.Data;

/// <summary>
/// Khởi tạo lược đồ CSDL an toàn cho cả PostgreSQL (Neon/Render) và SQLite (chống bẫy #28 EnsureCreated() NO-OP),
/// đồng thời nạp dữ liệu mẫu chuẩn tiếng Việt có dấu một cách idempotent cho toàn bộ 23 bảng nghiệp vụ.
/// </summary>
public static class Seeder
{
    /// <summary>
    /// Bảo đảm lược đồ DB đầy đủ và nạp dữ liệu mẫu nếu thiếu.
    /// An toàn khi gọi lặp lại nhiều lần trên cả SQLite và PostgreSQL.
    /// </summary>
    /// <param name="db">Phiên <see cref="AppDbContext"/> hiện hành.</param>
    public static void Initialize(AppDbContext db)
    {
        db.Database.EnsureCreated();
        VinaCore.Data.VinaEfSchemaHealer.EnsureSchema(db);
        if (db.Database.IsSqlite()) MigrateSqliteAuto(db);
        else if (db.Database.IsNpgsql()) MigratePostgresAuto(db);
        SeedIdempotent(db);
    }

    /// <summary>
    /// Bổ sung bảng và cột mới cho PostgreSQL (Neon/Render) một cách idempotent khi <c>EnsureCreated()</c> bỏ qua DB đã tồn tại.
    /// </summary>
    public static void MigratePostgresAuto(AppDbContext db)
    {
        var conn = db.Database.GetDbConnection();
        var wasOpen = conn.State == System.Data.ConnectionState.Open;
        if (!wasOpen) conn.Open();
        try
        {
            var existingTables = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'";
                using var r = cmd.ExecuteReader();
                while (r.Read()) existingTables.Add(r.GetString(0));
            }

            foreach (var et in db.Model.GetEntityTypes())
            {
                var tableName = et.GetTableName();
                if (string.IsNullOrWhiteSpace(tableName)) continue;

                var props = et.GetProperties().ToList();
                var pkCols = et.FindPrimaryKey()?.Properties
                    .Select(p => p.GetColumnName())
                    .ToHashSet(StringComparer.OrdinalIgnoreCase)
                    ?? new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                if (!existingTables.Contains(tableName))
                {
                    var colDefs = props.Select(p =>
                    {
                        var colName = p.GetColumnName();
                        var isSingleIntPk = pkCols.Count == 1 && pkCols.Contains(colName)
                            && (p.ClrType == typeof(int) || p.ClrType == typeof(long));
                        if (isSingleIntPk)
                            return p.ClrType == typeof(long)
                                ? $"\"{colName}\" BIGSERIAL PRIMARY KEY"
                                : $"\"{colName}\" SERIAL PRIMARY KEY";
                        var sqlType = MapPostgresType(p.ClrType);
                        var pkClause = pkCols.Count == 1 && pkCols.Contains(colName) ? " PRIMARY KEY" : "";
                        var nullClause = p.IsNullable ? "" : $" NOT NULL DEFAULT {DefaultPostgresValue(p.ClrType)}";
                        return $"\"{colName}\" {sqlType}{pkClause}{nullClause}";
                    });
                    using var createCmd = conn.CreateCommand();
                    createCmd.CommandText = $"CREATE TABLE IF NOT EXISTS \"{tableName}\" ({string.Join(", ", colDefs)})";
                    createCmd.ExecuteNonQuery();
                    existingTables.Add(tableName);
                    continue;
                }

                var existingCols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                using (var colCmd = conn.CreateCommand())
                {
                    colCmd.CommandText = "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = @t";
                    var tp = colCmd.CreateParameter();
                    tp.ParameterName = "@t";
                    tp.Value = tableName;
                    colCmd.Parameters.Add(tp);
                    using var cr = colCmd.ExecuteReader();
                    while (cr.Read()) existingCols.Add(cr.GetString(0));
                }

                foreach (var p in props)
                {
                    var colName = p.GetColumnName();
                    if (existingCols.Contains(colName)) continue;
                    var sqlType = MapPostgresType(p.ClrType);
                    var nullPart = p.IsNullable ? "" : $" NOT NULL DEFAULT {DefaultPostgresValue(p.ClrType)}";
                    using var alterCmd = conn.CreateCommand();
                    alterCmd.CommandText = $"ALTER TABLE \"{tableName}\" ADD COLUMN IF NOT EXISTS \"{colName}\" {sqlType}{nullPart}";
                    alterCmd.ExecuteNonQuery();
                }
            }
        }
        finally
        {
            if (!wasOpen) conn.Close();
        }
    }

    private static string MapPostgresType(Type clrType)
    {
        var t = Nullable.GetUnderlyingType(clrType) ?? clrType;
        if (t == typeof(int) || t == typeof(short)) return "INTEGER";
        if (t == typeof(long)) return "BIGINT";
        if (t == typeof(bool)) return "BOOLEAN";
        if (t == typeof(decimal)) return "NUMERIC";
        if (t == typeof(double) || t == typeof(float)) return "DOUBLE PRECISION";
        if (t == typeof(DateTime)) return "TIMESTAMP WITHOUT TIME ZONE";
        return "TEXT";
    }

    private static string DefaultPostgresValue(Type clrType)
    {
        var t = Nullable.GetUnderlyingType(clrType) ?? clrType;
        if (t == typeof(bool)) return "FALSE";
        if (t == typeof(int) || t == typeof(long) || t == typeof(short) || t == typeof(double) || t == typeof(float) || t == typeof(decimal)) return "0";
        if (t == typeof(DateTime)) return "CURRENT_TIMESTAMP";
        return "''";
    }

    /// <summary>
    /// Bẫy #28: <c>EnsureCreated()</c> bỏ qua nếu tệp SQLite đã tồn tại từ phiên bản cũ.
    /// Hàm này duyệt toàn bộ EF Model:
    /// <list type="bullet">
    ///   <item>Tạo bảng còn thiếu bằng <c>CREATE TABLE IF NOT EXISTS</c></item>
    ///   <item>Thêm cột còn thiếu bằng <c>ALTER TABLE ... ADD COLUMN</c> (idempotent)</item>
    /// </list>
    /// </summary>
    /// <param name="db">Phiên <see cref="AppDbContext"/> đang dùng provider SQLite.</param>
    public static void MigrateSqliteAuto(AppDbContext db)
    {
        var conn = db.Database.GetDbConnection();
        var wasOpen = conn.State == System.Data.ConnectionState.Open;
        if (!wasOpen) conn.Open();
        try
        {
            var existingTables = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = "SELECT name FROM sqlite_master WHERE type='table'";
                using var r = cmd.ExecuteReader();
                while (r.Read()) existingTables.Add(r.GetString(0));
            }

            foreach (var et in db.Model.GetEntityTypes())
            {
                var tableName = et.GetTableName();
                if (string.IsNullOrWhiteSpace(tableName)) continue;

                var props = et.GetProperties().ToList();
                var pkCols = et.FindPrimaryKey()?.Properties
                    .Select(p => p.GetColumnName())
                    .ToHashSet(StringComparer.OrdinalIgnoreCase)
                    ?? new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                if (!existingTables.Contains(tableName))
                {
                    var colDefs = props.Select(p =>
                    {
                        var colName = p.GetColumnName();
                        var sqlType = MapSqliteType(p.ClrType);
                        var isSingleIntPk = pkCols.Count == 1 && pkCols.Contains(colName)
                            && (p.ClrType == typeof(int) || p.ClrType == typeof(long));
                        if (isSingleIntPk) return $"\"{colName}\" INTEGER PRIMARY KEY AUTOINCREMENT";
                        var pkClause = pkCols.Count == 1 && pkCols.Contains(colName) ? " PRIMARY KEY" : "";
                        var nullClause = p.IsNullable ? "" : $" NOT NULL DEFAULT {DefaultSqlValue(p.ClrType)}";
                        return $"\"{colName}\" {sqlType}{pkClause}{nullClause}";
                    });
                    using var createCmd = conn.CreateCommand();
                    createCmd.CommandText = $"CREATE TABLE IF NOT EXISTS \"{tableName}\" ({string.Join(", ", colDefs)})";
                    createCmd.ExecuteNonQuery();
                    existingTables.Add(tableName);
                    continue;
                }

                var existingCols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                using (var pragmaCmd = conn.CreateCommand())
                {
                    pragmaCmd.CommandText = $"PRAGMA table_info(\"{tableName}\")";
                    using var pr = pragmaCmd.ExecuteReader();
                    while (pr.Read()) existingCols.Add(pr.GetString(1));
                }

                foreach (var p in props)
                {
                    var colName = p.GetColumnName();
                    if (existingCols.Contains(colName)) continue;
                    var sqlType = MapSqliteType(p.ClrType);
                    var defVal = p.IsNullable ? "NULL" : DefaultSqlValue(p.ClrType);
                    var nullPart = p.IsNullable ? "" : $" NOT NULL DEFAULT {defVal}";
                    using var alterCmd = conn.CreateCommand();
                    alterCmd.CommandText = $"ALTER TABLE \"{tableName}\" ADD COLUMN \"{colName}\" {sqlType}{nullPart}";
                    alterCmd.ExecuteNonQuery();
                }
            }
        }
        finally
        {
            if (!wasOpen) conn.Close();
        }
    }

    private static string MapSqliteType(Type clrType)
    {
        var t = Nullable.GetUnderlyingType(clrType) ?? clrType;
        if (t == typeof(int) || t == typeof(long) || t == typeof(short) || t == typeof(bool)) return "INTEGER";
        if (t == typeof(double) || t == typeof(float) || t == typeof(decimal)) return "REAL";
        return "TEXT";
    }

    private static string DefaultSqlValue(Type clrType)
    {
        var t = Nullable.GetUnderlyingType(clrType) ?? clrType;
        if (t == typeof(int) || t == typeof(long) || t == typeof(short) || t == typeof(bool)) return "0";
        if (t == typeof(double) || t == typeof(float) || t == typeof(decimal)) return "0";
        return "''";
    }

    private static void SeedIdempotent(AppDbContext db)
    {
        SeedAppointments(db);
        SeedDeals(db);
        SeedRepairOrders(db);
        SeedLoyaltyAndPrograms(db);
        SeedMemberRegistrations(db);
        SeedShowroomAndNews(db);
        SeedWarrantyAndCsat(db);
        SeedEnterpriseMastersAndGarage(db);
        SeedWave23AndMobilePlatform(db);
        db.SaveChanges();
    }

    /// <summary>Nạp 14 lịch hẹn dịch vụ mẫu (Ser_App) đa trạng thái trên toàn hệ thống đại lý Hyundai.</summary>
    private static void SeedAppointments(AppDbContext db)
    {
        var existing = db.SerApps.Select(x => x.AppCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var items = new SerAppEntity[]
        {
            new()
            {
                AppCode = "APP001", AppNo = "HTC.HN01-260925001", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerMobile = "0912345678",
                CustomerIDCardNo = "001085001234", CustomerAddress = "12 Trần Duy Hưng, Cầu Giấy, Hà Nội",
                PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI",
                ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt",
                AppDateTime = "2026-09-29 09:00:00", AppTime = "09:00", CusRequest = "Bảo dưỡng định kỳ 10.000 km",
                CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HN01",
                CreateDateTime = "2026-09-25 10:15", LogLUDTime = "2026-09-25 10:30:00"
            },
            new()
            {
                AppCode = "APP002", AppNo = "HTC.HCM01-260926002", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc", CustomerMobile = "0988776655",
                CustomerIDCardNo = "079092004321", CustomerAddress = "45 Nguyễn Văn Linh, Quận 7, TP.HCM",
                PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002", TradeMarkCode = "HYUNDAI",
                ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid",
                AppDateTime = "2026-09-30 14:00:00", AppTime = "14:00", CusRequest = "Kiểm tra hệ thống phanh & thay dầu",
                CVDVCode = "CVDV02", CVDVName = "Phạm Quốc Huy", DealerCode = "HTC.HCM01",
                CreateDateTime = "2026-09-26 08:20", LogLUDTime = "2026-09-26 09:00:00"
            },
            new()
            {
                AppCode = "APP003", AppNo = "HTC.HN01-260927003", AppStatus = "1", Source = "HYUNDAIME",
                CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", CustomerMobile = "0903112233",
                CustomerIDCardNo = "001090005678", CustomerAddress = "88 Láng Hạ, Đống Đa, Hà Nội",
                PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003", TradeMarkCode = "HYUNDAI",
                ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp",
                AppDateTime = "2026-10-02 10:30:00", AppTime = "10:30", CusRequest = "Chờ xác nhận lịch hẹn từ đại lý",
                CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HN01",
                CreateDateTime = "2026-09-27 11:00", LogLUDTime = "2026-09-27 11:05:00"
            },
            new()
            {
                AppCode = "APP004", AppNo = "HTC.HN02-260928001", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1004", CustomerName = "Phạm Quang Minh", CustomerMobile = "0913456789",
                CustomerIDCardNo = "001088002345", CustomerAddress = "205 Xuân Thủy, Cầu Giấy, Hà Nội",
                PlateNo = "30K-246.80", VIN = "RLUA241BBN0001004", TradeMarkCode = "HYUNDAI",
                ModelCode = "ACCENT", ModelName = "Hyundai Accent 1.5 AT Đặc biệt",
                AppDateTime = "2026-10-03 08:30:00", AppTime = "08:30", CusRequest = "Bảo dưỡng cấp 20.000 km & vệ sinh điều hòa",
                CVDVCode = "CVDV03", CVDVName = "Nguyễn Hoàng Nam", DealerCode = "HTC.HN02",
                CreateDateTime = "2026-09-28 09:10", LogLUDTime = "2026-09-28 09:25:00"
            },
            new()
            {
                AppCode = "APP005", AppNo = "HTC.DN01-260929001", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1005", CustomerName = "Võ Thị Thanh Hà", CustomerMobile = "0905223344",
                CustomerIDCardNo = "048191003456", CustomerAddress = "112 Nguyễn Hữu Thọ, Hải Châu, Đà Nẵng",
                PlateNo = "43A-789.12", VIN = "RLUA241BBN0001005", TradeMarkCode = "HYUNDAI",
                ModelCode = "PALISADE", ModelName = "Hyundai Palisade Exclusive 7 chỗ",
                AppDateTime = "2026-10-04 09:00:00", AppTime = "09:00", CusRequest = "Kiểm tra áp suất lốp & cập nhật phần mềm AVN",
                CVDVCode = "CVDV02", CVDVName = "Phạm Quốc Huy", DealerCode = "HTC.DN01",
                CreateDateTime = "2026-09-29 14:15", LogLUDTime = "2026-09-29 14:40:00"
            },
            new()
            {
                AppCode = "APP006", AppNo = "HTC.HCM01-260930001", AppStatus = "1", Source = "HYUNDAIME",
                CustomerCode = "CUS1006", CustomerName = "Trương Tấn Phát", CustomerMobile = "0938667788",
                CustomerIDCardNo = "079087006543", CustomerAddress = "78 Xa lộ Hà Nội, TP. Thủ Đức, TP.HCM",
                PlateNo = "51L-334.55", VIN = "RLUA241BBN0001006", TradeMarkCode = "HYUNDAI",
                ModelCode = "IONIQ5", ModelName = "Hyundai IONIQ 5 Prestige",
                AppDateTime = "2026-10-05 13:30:00", AppTime = "13:30", CusRequest = "Kiểm tra pin cao áp định kỳ 15.000 km",
                CVDVCode = "CVDV02", CVDVName = "Phạm Quốc Huy", DealerCode = "HTC.HCM01",
                CreateDateTime = "2026-09-30 10:00", LogLUDTime = "2026-09-30 10:15:00"
            },
            new()
            {
                AppCode = "APP007", AppNo = "HTC.HP01-261001001", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1007", CustomerName = "Bùi Đức Thắng", CustomerMobile = "0912889900",
                CustomerIDCardNo = "031086007788", CustomerAddress = "36 Lê Hồng Phong, Ngô Quyền, Hải Phòng",
                PlateNo = "15A-901.23", VIN = "RLUA241BBN0001007", TradeMarkCode = "HYUNDAI",
                ModelCode = "CUSTO", ModelName = "Hyundai Custin 2.0T Cao cấp",
                AppDateTime = "2026-10-06 08:00:00", AppTime = "08:00", CusRequest = "Thay dầu hộp số & kiểm tra gầm xe",
                CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HP01",
                CreateDateTime = "2026-10-01 08:45", LogLUDTime = "2026-10-01 09:10:00"
            },
            new()
            {
                AppCode = "APP008", AppNo = "HTC.HN01-261002001", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1008", CustomerName = "Ngô Thị Mai Phương", CustomerMobile = "0979445566",
                CustomerIDCardNo = "001194008899", CustomerAddress = "18 Hoàng Quốc Việt, Bắc Từ Liêm, Hà Nội",
                PlateNo = "30K-412.79", VIN = "RLUA241BBN0001008", TradeMarkCode = "HYUNDAI",
                ModelCode = "STARGAZER", ModelName = "Hyundai Stargazer X Cao cấp",
                AppDateTime = "2026-10-07 15:00:00", AppTime = "15:00", CusRequest = "Bảo dưỡng lần đầu 1.000 km miễn phí công",
                CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HN01",
                CreateDateTime = "2026-10-02 11:20", LogLUDTime = "2026-10-02 11:45:00"
            },
            new()
            {
                AppCode = "APP009", AppNo = "HTC.HCM01-261003001", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1009", CustomerName = "Huỳnh Văn Kiên", CustomerMobile = "0909114477",
                CustomerIDCardNo = "079083009911", CustomerAddress = "210 Cộng Hòa, Tân Bình, TP.HCM",
                PlateNo = "51H-808.09", VIN = "RLUA241BBN0001009", TradeMarkCode = "HYUNDAI",
                ModelCode = "ELANTRA", ModelName = "Hyundai Elantra N-Line",
                AppDateTime = "2026-10-08 10:00:00", AppTime = "10:00", CusRequest = "Cân chỉnh góc đặt bánh xe & đảo lốp",
                CVDVCode = "CVDV02", CVDVName = "Phạm Quốc Huy", DealerCode = "HTC.HCM01",
                CreateDateTime = "2026-10-03 09:05", LogLUDTime = "2026-10-03 09:30:00"
            },
            new()
            {
                AppCode = "APP010", AppNo = "HTC.HN02-261004001", AppStatus = "1", Source = "HYUNDAIME",
                CustomerCode = "CUS1010", CustomerName = "Đặng Quốc Việt", CustomerMobile = "0983556677",
                CustomerIDCardNo = "001091003322", CustomerAddress = "55 Phạm Hùng, Nam Từ Liêm, Hà Nội",
                PlateNo = "30L-118.68", VIN = "RLUA241BBN0001010", TradeMarkCode = "HYUNDAI",
                ModelCode = "TUCSON", ModelName = "Hyundai Tucson 1.6 Turbo",
                AppDateTime = "2026-10-09 09:30:00", AppTime = "09:30", CusRequest = "Kiểm tra tiếng kêu cửa sổ trời",
                CVDVCode = "CVDV03", CVDVName = "Nguyễn Hoàng Nam", DealerCode = "HTC.HN02",
                CreateDateTime = "2026-10-04 16:00", LogLUDTime = "2026-10-04 16:10:00"
            },
            new()
            {
                AppCode = "APP011", AppNo = "HTC.DN01-261005001", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1011", CustomerName = "Lương Thị Thu Thảo", CustomerMobile = "0914778899",
                CustomerIDCardNo = "048193004411", CustomerAddress = "90 Điện Biên Phủ, Thanh Khê, Đà Nẵng",
                PlateNo = "43A-567.89", VIN = "RLUA241BBN0001011", TradeMarkCode = "HYUNDAI",
                ModelCode = "CRETA", ModelName = "Hyundai Creta Đặc biệt",
                AppDateTime = "2026-10-10 14:30:00", AppTime = "14:30", CusRequest = "Thay lọc gió động cơ & lọc gió điều hòa",
                CVDVCode = "CVDV02", CVDVName = "Phạm Quốc Huy", DealerCode = "HTC.DN01",
                CreateDateTime = "2026-10-05 10:40", LogLUDTime = "2026-10-05 11:00:00"
            },
            new()
            {
                AppCode = "APP012", AppNo = "HTC.HN01-261006001", AppStatus = "0", Source = "HYUNDAIME",
                CustomerCode = "CUS1012", CustomerName = "Hoàng Anh Tuấn", CustomerMobile = "0945667799",
                CustomerIDCardNo = "001089005544", CustomerAddress = "62 Giải Phóng, Hai Bà Trưng, Hà Nội",
                PlateNo = "30F-992.11", VIN = "RLUA241BBN0001012", TradeMarkCode = "HYUNDAI",
                ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Prestige",
                AppDateTime = "2026-10-11 08:30:00", AppTime = "08:30", CusRequest = "Khách đổi lịch sang tuần sau",
                CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HN01",
                CreateDateTime = "2026-10-06 08:15", LogLUDTime = "2026-10-06 12:00:00"
            },
            new()
            {
                AppCode = "APP013", AppNo = "HTC.HP01-261007001", AppStatus = "2", Source = "HYUNDAIME",
                CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerMobile = "0912345678",
                CustomerIDCardNo = "001085001234", CustomerAddress = "12 Trần Duy Hưng, Cầu Giấy, Hà Nội",
                PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI",
                ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt",
                AppDateTime = "2026-10-12 09:00:00", AppTime = "09:00", CusRequest = "Kiểm tra trước chuyến công tác dài ngày",
                CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HP01",
                CreateDateTime = "2026-10-07 13:20", LogLUDTime = "2026-10-07 13:50:00"
            },
            new()
            {
                AppCode = "APP014", AppNo = "HTC.HCM01-261008001", AppStatus = "1", Source = "HYUNDAIME",
                CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc", CustomerMobile = "0988776655",
                CustomerIDCardNo = "079092004321", CustomerAddress = "45 Nguyễn Văn Linh, Quận 7, TP.HCM",
                PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002", TradeMarkCode = "HYUNDAI",
                ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid",
                AppDateTime = "2026-10-14 15:30:00", AppTime = "15:30", CusRequest = "Đánh bóng & phủ ceramic thân xe",
                CVDVCode = "CVDV02", CVDVName = "Phạm Quốc Huy", DealerCode = "HTC.HCM01",
                CreateDateTime = "2026-10-08 09:40", LogLUDTime = "2026-10-08 09:50:00"
            }
        };

        foreach (var item in items)
        {
            if (existing.Add(item.AppCode)) db.SerApps.Add(item);
        }
    }

    /// <summary>Nạp 12 hợp đồng khách hàng mua xe mẫu (Dls_DealCustomer).</summary>
    private static void SeedDeals(AppDbContext db)
    {
        var existing = db.DlsDealCustomers.Select(x => x.DealNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var items = new DlsDealCustomerEntity[]
        {
            new() { DealNo = "DL202609001", CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerMobile = "0912345678", DealDate = "2026-09-10", CustomerIDCardNo = "001085001234", CustomerGender = "M", CustomerAddress = "12 Trần Duy Hưng, Cầu Giấy, Hà Nội", PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt", DealerCode = "HTC.HN01", CreateDateTime = "2026-09-10 09:00:00", LogLUDateTime = "2026-09-10 15:30:00" },
            new() { DealNo = "DL202609002", CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc", CustomerMobile = "0988776655", DealDate = "2026-09-15", CustomerIDCardNo = "079092004321", CustomerGender = "F", CustomerAddress = "45 Nguyễn Văn Linh, Quận 7, TP.HCM", PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid", DealerCode = "HTC.HCM01", CreateDateTime = "2026-09-15 10:00:00", LogLUDateTime = "2026-09-15 16:45:00" },
            new() { DealNo = "DL202609003", CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", CustomerMobile = "0903112233", DealDate = "2026-09-18", CustomerIDCardNo = "001090005678", CustomerGender = "M", CustomerAddress = "88 Láng Hạ, Đống Đa, Hà Nội", PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp", DealerCode = "HTC.HN01", CreateDateTime = "2026-09-18 09:30:00", LogLUDateTime = "2026-09-18 14:15:00" },
            new() { DealNo = "DL202609004", CustomerCode = "CUS1004", CustomerName = "Phạm Quang Minh", CustomerMobile = "0913456789", DealDate = "2026-09-20", CustomerIDCardNo = "001088002345", CustomerGender = "M", CustomerAddress = "205 Xuân Thủy, Cầu Giấy, Hà Nội", PlateNo = "30K-246.80", VIN = "RLUA241BBN0001004", TradeMarkCode = "HYUNDAI", ModelCode = "ACCENT", ModelName = "Hyundai Accent 1.5 AT Đặc biệt", DealerCode = "HTC.HN02", CreateDateTime = "2026-09-20 11:00:00", LogLUDateTime = "2026-09-20 17:00:00" },
            new() { DealNo = "DL202609005", CustomerCode = "CUS1005", CustomerName = "Võ Thị Thanh Hà", CustomerMobile = "0905223344", DealDate = "2026-09-22", CustomerIDCardNo = "048191003456", CustomerGender = "F", CustomerAddress = "112 Nguyễn Hữu Thọ, Hải Châu, Đà Nẵng", PlateNo = "43A-789.12", VIN = "RLUA241BBN0001005", TradeMarkCode = "HYUNDAI", ModelCode = "PALISADE", ModelName = "Hyundai Palisade Exclusive 7 chỗ", DealerCode = "HTC.DN01", CreateDateTime = "2026-09-22 10:20:00", LogLUDateTime = "2026-09-22 16:10:00" },
            new() { DealNo = "DL202609006", CustomerCode = "CUS1006", CustomerName = "Trương Tấn Phát", CustomerMobile = "0938667788", DealDate = "2026-09-24", CustomerIDCardNo = "079087006543", CustomerGender = "M", CustomerAddress = "78 Xa lộ Hà Nội, TP. Thủ Đức, TP.HCM", PlateNo = "51L-334.55", VIN = "RLUA241BBN0001006", TradeMarkCode = "HYUNDAI", ModelCode = "IONIQ5", ModelName = "Hyundai IONIQ 5 Prestige", DealerCode = "HTC.HCM01", CreateDateTime = "2026-09-24 08:45:00", LogLUDateTime = "2026-09-24 15:40:00" },
            new() { DealNo = "DL202609007", CustomerCode = "CUS1007", CustomerName = "Bùi Đức Thắng", CustomerMobile = "0912889900", DealDate = "2026-09-26", CustomerIDCardNo = "031086007788", CustomerGender = "M", CustomerAddress = "36 Lê Hồng Phong, Ngô Quyền, Hải Phòng", PlateNo = "15A-901.23", VIN = "RLUA241BBN0001007", TradeMarkCode = "HYUNDAI", ModelCode = "CUSTO", ModelName = "Hyundai Custin 2.0T Cao cấp", DealerCode = "HTC.HP01", CreateDateTime = "2026-09-26 09:15:00", LogLUDateTime = "2026-09-26 14:20:00" },
            new() { DealNo = "DL202609008", CustomerCode = "CUS1008", CustomerName = "Ngô Thị Mai Phương", CustomerMobile = "0979445566", DealDate = "2026-09-28", CustomerIDCardNo = "001194008899", CustomerGender = "F", CustomerAddress = "18 Hoàng Quốc Việt, Bắc Từ Liêm, Hà Nội", PlateNo = "30K-412.79", VIN = "RLUA241BBN0001008", TradeMarkCode = "HYUNDAI", ModelCode = "STARGAZER", ModelName = "Hyundai Stargazer X Cao cấp", DealerCode = "HTC.HN01", CreateDateTime = "2026-09-28 13:30:00", LogLUDateTime = "2026-09-28 17:45:00" },
            new() { DealNo = "DL202610009", CustomerCode = "CUS1009", CustomerName = "Huỳnh Văn Kiên", CustomerMobile = "0909114477", DealDate = "2026-10-01", CustomerIDCardNo = "079083009911", CustomerGender = "M", CustomerAddress = "210 Cộng Hòa, Tân Bình, TP.HCM", PlateNo = "51H-808.09", VIN = "RLUA241BBN0001009", TradeMarkCode = "HYUNDAI", ModelCode = "ELANTRA", ModelName = "Hyundai Elantra N-Line", DealerCode = "HTC.HCM01", CreateDateTime = "2026-10-01 09:00:00", LogLUDateTime = "2026-10-01 16:00:00" },
            new() { DealNo = "DL202610010", CustomerCode = "CUS1010", CustomerName = "Đặng Quốc Việt", CustomerMobile = "0983556677", DealDate = "2026-10-03", CustomerIDCardNo = "001091003322", CustomerGender = "M", CustomerAddress = "55 Phạm Hùng, Nam Từ Liêm, Hà Nội", PlateNo = "30L-118.68", VIN = "RLUA241BBN0001010", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 1.6 Turbo", DealerCode = "HTC.HN02", CreateDateTime = "2026-10-03 10:15:00", LogLUDateTime = "2026-10-03 15:20:00" },
            new() { DealNo = "DL202610011", CustomerCode = "CUS1011", CustomerName = "Lương Thị Thu Thảo", CustomerMobile = "0914778899", DealDate = "2026-10-05", CustomerIDCardNo = "048193004411", CustomerGender = "F", CustomerAddress = "90 Điện Biên Phủ, Thanh Khê, Đà Nẵng", PlateNo = "43A-567.89", VIN = "RLUA241BBN0001011", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Đặc biệt", DealerCode = "HTC.DN01", CreateDateTime = "2026-10-05 08:30:00", LogLUDateTime = "2026-10-05 14:50:00" },
            new() { DealNo = "DL202610012", CustomerCode = "CUS1012", CustomerName = "Hoàng Anh Tuấn", CustomerMobile = "0945667799", DealDate = "2026-10-07", CustomerIDCardNo = "001089005544", CustomerGender = "M", CustomerAddress = "62 Giải Phóng, Hai Bà Trưng, Hà Nội", PlateNo = "30F-992.11", VIN = "RLUA241BBN0001012", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Prestige", DealerCode = "HTC.HN01", CreateDateTime = "2026-10-07 11:10:00", LogLUDateTime = "2026-10-07 16:30:00" }
        };

        foreach (var item in items)
        {
            if (existing.Add(item.DealNo)) db.DlsDealCustomers.Add(item);
        }
    }

    /// <summary>
    /// Nạp 14 lệnh sửa chữa mẫu (Ser_RO), bảo toàn cặp ROID 1001/1002 cùng biển số/đại lý để kiểm guard Max(ROID),
    /// cùng RO làm lại (IsReRepair='1') và các trạng thái CRE/PRT/HRO/INGA/RPRD/CEND/FNS.
    /// </summary>
    private static void SeedRepairOrders(AppDbContext db)
    {
        var existing = db.SerRos.Select(x => x.ROID).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var items = new SerRoEntity[]
        {
            new()
            {
                RoNumericId = 1001, ROID = "1001", RONo = "RO-HN01-260801",
                CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerMobile = "0912345678",
                CustomerIDCardNo = "001085001234", CustomerGender = "M", CustomerAddress = "12 Trần Duy Hưng, Cầu Giấy, Hà Nội",
                CarID = "CAR01", PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001",
                TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt",
                DealerCode = "HTC.HN01", ReminderMaintanceDate = "2026-09-29 00:00:00",
                CheckInDateTime = "2026-08-01 08:30:00", ActualDeliveryDate = "2026-08-01 11:30:00",
                PlanedDeliveryDateTime = "2026-08-01 12:00:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Bảo dưỡng cấp 5.000 km (RO cũ)", KM = "5100", CreatorCode = "CVDV01", Creator = "Trần Minh Tuấn",
                IsReRepair = "0", ROType = "BDD", ExpenseType = "ROREPAIR",
                Price = 1500000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-08-01 08:30:00", LogLUDateTime = "2026-08-01 11:35:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1002, ROID = "1002", RONo = "RO-HN01-260920",
                CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerMobile = "0912345678",
                CustomerIDCardNo = "001085001234", CustomerGender = "M", CustomerAddress = "12 Trần Duy Hưng, Cầu Giấy, Hà Nội",
                CarID = "CAR01", PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001",
                TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt",
                DealerCode = "HTC.HN01", ReminderMaintanceDate = "2026-10-15 00:00:00",
                CheckInDateTime = "2026-09-20 09:00:00", ActualDeliveryDate = "2026-09-20 14:30:00",
                PlanedDeliveryDateTime = "2026-09-20 15:00:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Bảo dưỡng 10.000 km + cân bằng động", KM = "10250", CreatorCode = "CVDV01", Creator = "Trần Minh Tuấn",
                IsReRepair = "0", ROType = "BDD", ExpenseType = "ROREPAIR",
                Price = 3200000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-09-20 09:00:00", LogLUDateTime = "2026-09-20 14:40:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1003, ROID = "1003", RONo = "RO-HCM01-260925",
                CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc", CustomerMobile = "0988776655",
                CustomerIDCardNo = "079092004321", CustomerGender = "F", CustomerAddress = "45 Nguyễn Văn Linh, Quận 7, TP.HCM",
                CarID = "CAR02", PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002",
                TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid",
                DealerCode = "HTC.HCM01", ReminderMaintanceDate = "2026-09-29 00:00:00",
                CheckInDateTime = "2026-09-25 10:00:00", ActualDeliveryDate = "2026-09-25 16:00:00",
                PlanedDeliveryDateTime = "2026-09-25 16:30:00", StatusCode = "INGA", FlagPause = "0",
                CusRequest = "Sửa chữa thân vỏ có bảo hiểm", KM = "18500", CreatorCode = "CVDV02", Creator = "Phạm Quốc Huy",
                IsReRepair = "0", ROType = "SCD", ExpenseType = "ROINSURANCE",
                Price = 5000000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 4500000,
                CreateDateTime = "2026-09-25 10:00:00", LogLUDateTime = "2026-09-25 16:10:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1004, ROID = "1004", RONo = "RO-HN01-260926",
                CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", CustomerMobile = "0903112233",
                CustomerIDCardNo = "001090005678", CustomerGender = "M", CustomerAddress = "88 Láng Hạ, Đống Đa, Hà Nội",
                CarID = "CAR03", PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003",
                TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp",
                DealerCode = "HTC.HN01", ReminderMaintanceDate = "2026-09-25 00:00:00",
                CheckInDateTime = "2026-09-26 08:00:00", ActualDeliveryDate = "2026-09-26 11:00:00",
                PlanedDeliveryDateTime = "2026-09-26 11:30:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Kiểm tra lại sơn (ReRepair - không mời khảo sát)", KM = "8200", CreatorCode = "CVDV01", Creator = "Trần Minh Tuấn",
                IsReRepair = "1", ROType = "SCS", ExpenseType = "ROREPAIR",
                Price = 0, Quantity = 1, Factor = 1, VAT = 0, InsurancePrice = 0,
                CreateDateTime = "2026-09-26 08:00:00", LogLUDateTime = "2026-09-26 11:05:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1005, ROID = "1005", RONo = "RO-HN02-260927",
                CustomerCode = "CUS1004", CustomerName = "Phạm Quang Minh", CustomerMobile = "0913456789",
                CustomerIDCardNo = "001088002345", CustomerGender = "M", CustomerAddress = "205 Xuân Thủy, Cầu Giấy, Hà Nội",
                CarID = "CAR04", PlateNo = "30K-246.80", VIN = "RLUA241BBN0001004",
                TradeMarkCode = "HYUNDAI", ModelCode = "ACCENT", ModelName = "Hyundai Accent 1.5 AT Đặc biệt",
                DealerCode = "HTC.HN02", ReminderMaintanceDate = "2026-09-29 00:00:00",
                CheckInDateTime = "2026-09-27 08:15:00", ActualDeliveryDate = "2026-09-27 11:45:00",
                PlanedDeliveryDateTime = "2026-09-27 12:00:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Bảo dưỡng cấp 20.000 km & thay bugi", KM = "20100", CreatorCode = "CVDV03", Creator = "Nguyễn Hoàng Nam",
                IsReRepair = "0", ROType = "BDD", ExpenseType = "ROREPAIR",
                Price = 2850000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-09-27 08:15:00", LogLUDateTime = "2026-09-27 11:50:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1006, ROID = "1006", RONo = "RO-DN01-260928",
                CustomerCode = "CUS1005", CustomerName = "Võ Thị Thanh Hà", CustomerMobile = "0905223344",
                CustomerIDCardNo = "048191003456", CustomerGender = "F", CustomerAddress = "112 Nguyễn Hữu Thọ, Hải Châu, Đà Nẵng",
                CarID = "CAR05", PlateNo = "43A-789.12", VIN = "RLUA241BBN0001005",
                TradeMarkCode = "HYUNDAI", ModelCode = "PALISADE", ModelName = "Hyundai Palisade Exclusive 7 chỗ",
                DealerCode = "HTC.DN01", ReminderMaintanceDate = "2026-12-15 00:00:00",
                CheckInDateTime = "2026-09-28 09:00:00", ActualDeliveryDate = "2026-09-28 15:20:00",
                PlanedDeliveryDateTime = "2026-09-28 16:00:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Bảo dưỡng 30.000 km + thay má phanh trước", KM = "29800", CreatorCode = "CVDV02", Creator = "Phạm Quốc Huy",
                IsReRepair = "0", ROType = "BDD", ExpenseType = "ROREPAIR",
                Price = 6400000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-09-28 09:00:00", LogLUDateTime = "2026-09-28 15:30:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1007, ROID = "1007", RONo = "RO-HCM01-260929",
                CustomerCode = "CUS1006", CustomerName = "Trương Tấn Phát", CustomerMobile = "0938667788",
                CustomerIDCardNo = "079087006543", CustomerGender = "M", CustomerAddress = "78 Xa lộ Hà Nội, TP. Thủ Đức, TP.HCM",
                CarID = "CAR06", PlateNo = "51L-334.55", VIN = "RLUA241BBN0001006",
                TradeMarkCode = "HYUNDAI", ModelCode = "IONIQ5", ModelName = "Hyundai IONIQ 5 Prestige",
                DealerCode = "HTC.HCM01", ReminderMaintanceDate = "2027-01-10 00:00:00",
                CheckInDateTime = "2026-09-29 10:30:00", ActualDeliveryDate = null,
                PlanedDeliveryDateTime = "2026-09-29 17:00:00", StatusCode = "RPRD", FlagPause = "0",
                CusRequest = "Chẩn đoán hệ thống làm mát pin & cập nhật ICCU", KM = "15200", CreatorCode = "CVDV02", Creator = "Phạm Quốc Huy",
                IsReRepair = "0", ROType = "SCC", ExpenseType = "ROREPAIR",
                Price = 1950000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-09-29 10:30:00", LogLUDateTime = "2026-09-29 15:40:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1008, ROID = "1008", RONo = "RO-HP01-260930",
                CustomerCode = "CUS1007", CustomerName = "Bùi Đức Thắng", CustomerMobile = "0912889900",
                CustomerIDCardNo = "031086007788", CustomerGender = "M", CustomerAddress = "36 Lê Hồng Phong, Ngô Quyền, Hải Phòng",
                CarID = "CAR07", PlateNo = "15A-901.23", VIN = "RLUA241BBN0001007",
                TradeMarkCode = "HYUNDAI", ModelCode = "CUSTO", ModelName = "Hyundai Custin 2.0T Cao cấp",
                DealerCode = "HTC.HP01", ReminderMaintanceDate = "2026-12-30 00:00:00",
                CheckInDateTime = "2026-09-30 08:30:00", ActualDeliveryDate = "2026-09-30 14:00:00",
                PlanedDeliveryDateTime = "2026-09-30 14:30:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Thay dầu hộp số tự động & vệ sinh kim phun", KM = "40200", CreatorCode = "CVDV01", Creator = "Trần Minh Tuấn",
                IsReRepair = "0", ROType = "BDD", ExpenseType = "ROREPAIR",
                Price = 5800000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-09-30 08:30:00", LogLUDateTime = "2026-09-30 14:15:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1009, ROID = "1009", RONo = "RO-HN01-261001",
                CustomerCode = "CUS1008", CustomerName = "Ngô Thị Mai Phương", CustomerMobile = "0979445566",
                CustomerIDCardNo = "001194008899", CustomerGender = "F", CustomerAddress = "18 Hoàng Quốc Việt, Bắc Từ Liêm, Hà Nội",
                CarID = "CAR08", PlateNo = "30K-412.79", VIN = "RLUA241BBN0001008",
                TradeMarkCode = "HYUNDAI", ModelCode = "STARGAZER", ModelName = "Hyundai Stargazer X Cao cấp",
                DealerCode = "HTC.HN01", ReminderMaintanceDate = "2027-01-05 00:00:00",
                CheckInDateTime = "2026-10-01 09:30:00", ActualDeliveryDate = null,
                PlanedDeliveryDateTime = "2026-10-01 16:00:00", StatusCode = "CEND", FlagPause = "0",
                CusRequest = "Sơn dặm cản trước & đánh bóng toàn xe", KM = "6400", CreatorCode = "CVDV01", Creator = "Trần Minh Tuấn",
                IsReRepair = "0", ROType = "SCS", ExpenseType = "ROINSURANCE",
                Price = 4200000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 3000000,
                CreateDateTime = "2026-10-01 09:30:00", LogLUDateTime = "2026-10-01 15:10:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1010, ROID = "1010", RONo = "RO-HCM01-261002",
                CustomerCode = "CUS1009", CustomerName = "Huỳnh Văn Kiên", CustomerMobile = "0909114477",
                CustomerIDCardNo = "079083009911", CustomerGender = "M", CustomerAddress = "210 Cộng Hòa, Tân Bình, TP.HCM",
                CarID = "CAR09", PlateNo = "51H-808.09", VIN = "RLUA241BBN0001009",
                TradeMarkCode = "HYUNDAI", ModelCode = "ELANTRA", ModelName = "Hyundai Elantra N-Line",
                DealerCode = "HTC.HCM01", ReminderMaintanceDate = "2027-02-01 00:00:00",
                CheckInDateTime = "2026-10-02 10:00:00", ActualDeliveryDate = "2026-10-02 13:15:00",
                PlanedDeliveryDateTime = "2026-10-02 14:00:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Thay 4 lốp Michelin & cân chỉnh thước lái 3D", KM = "35000", CreatorCode = "CVDV02", Creator = "Phạm Quốc Huy",
                IsReRepair = "0", ROType = "SCC", ExpenseType = "ROREPAIR",
                Price = 11200000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-10-02 10:00:00", LogLUDateTime = "2026-10-02 13:20:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1011, ROID = "1011", RONo = "RO-HN02-261003",
                CustomerCode = "CUS1010", CustomerName = "Đặng Quốc Việt", CustomerMobile = "0983556677",
                CustomerIDCardNo = "001091003322", CustomerGender = "M", CustomerAddress = "55 Phạm Hùng, Nam Từ Liêm, Hà Nội",
                CarID = "CAR10", PlateNo = "30L-118.68", VIN = "RLUA241BBN0001010",
                TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 1.6 Turbo",
                DealerCode = "HTC.HN02", ReminderMaintanceDate = "2027-02-15 00:00:00",
                CheckInDateTime = "2026-10-03 08:45:00", ActualDeliveryDate = null,
                PlanedDeliveryDateTime = "2026-10-03 17:30:00", StatusCode = "CRE", FlagPause = "0",
                CusRequest = "Tiếp nhận kiểm tra điều hòa & cảm biến áp suất lốp", KM = "12700", CreatorCode = "CVDV03", Creator = "Nguyễn Hoàng Nam",
                IsReRepair = "0", ROType = "SCC", ExpenseType = "ROREPAIR",
                Price = 2400000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-10-03 08:45:00", LogLUDateTime = "2026-10-03 09:00:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1012, ROID = "1012", RONo = "RO-DN01-261004",
                CustomerCode = "CUS1011", CustomerName = "Lương Thị Thu Thảo", CustomerMobile = "0914778899",
                CustomerIDCardNo = "048193004411", CustomerGender = "F", CustomerAddress = "90 Điện Biên Phủ, Thanh Khê, Đà Nẵng",
                CarID = "CAR11", PlateNo = "43A-567.89", VIN = "RLUA241BBN0001011",
                TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Đặc biệt",
                DealerCode = "HTC.DN01", ReminderMaintanceDate = "2027-03-01 00:00:00",
                CheckInDateTime = "2026-10-04 14:00:00", ActualDeliveryDate = "2026-10-04 16:40:00",
                PlanedDeliveryDateTime = "2026-10-04 17:00:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Bảo dưỡng 15.000 km + thay gạt mưa chính hãng", KM = "15100", CreatorCode = "CVDV02", Creator = "Phạm Quốc Huy",
                IsReRepair = "0", ROType = "BDD", ExpenseType = "ROREPAIR",
                Price = 2100000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-10-04 14:00:00", LogLUDateTime = "2026-10-04 16:45:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1013, ROID = "1013", RONo = "RO-HN01-261005",
                CustomerCode = "CUS1012", CustomerName = "Hoàng Anh Tuấn", CustomerMobile = "0945667799",
                CustomerIDCardNo = "001089005544", CustomerGender = "M", CustomerAddress = "62 Giải Phóng, Hai Bà Trưng, Hà Nội",
                CarID = "CAR12", PlateNo = "30F-992.11", VIN = "RLUA241BBN0001012",
                TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Prestige",
                DealerCode = "HTC.HN01", ReminderMaintanceDate = "2027-03-10 00:00:00",
                CheckInDateTime = "2026-10-05 09:00:00", ActualDeliveryDate = null,
                PlanedDeliveryDateTime = "2026-10-06 16:00:00", StatusCode = "PRT", FlagPause = "0",
                CusRequest = "Chờ xuất kho phụ tùng gương chiếu hậu điện", KM = "24500", CreatorCode = "CVDV01", Creator = "Trần Minh Tuấn",
                IsReRepair = "0", ROType = "SCD", ExpenseType = "ROINSURANCE",
                Price = 8500000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 7000000,
                CreateDateTime = "2026-10-05 09:00:00", LogLUDateTime = "2026-10-05 11:20:00", DeletionStatus = "0"
            },
            new()
            {
                RoNumericId = 1014, ROID = "1014", RONo = "RO-HN02-261006",
                CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", CustomerMobile = "0903112233",
                CustomerIDCardNo = "001090005678", CustomerGender = "M", CustomerAddress = "88 Láng Hạ, Đống Đa, Hà Nội",
                CarID = "CAR03", PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003",
                TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp",
                DealerCode = "HTC.HN02", ReminderMaintanceDate = "2026-09-29 00:00:00",
                CheckInDateTime = "2026-10-06 10:15:00", ActualDeliveryDate = "2026-10-06 13:30:00",
                PlanedDeliveryDateTime = "2026-10-06 14:00:00", StatusCode = "FNS", FlagPause = "0",
                CusRequest = "Bảo dưỡng định kỳ 10.000 km & vệ sinh buồng đốt", KM = "10320", CreatorCode = "CVDV03", Creator = "Nguyễn Hoàng Nam",
                IsReRepair = "0", ROType = "BDD", ExpenseType = "ROREPAIR",
                Price = 2950000, Quantity = 1, Factor = 1, VAT = 10, InsurancePrice = 0,
                CreateDateTime = "2026-10-06 10:15:00", LogLUDateTime = "2026-10-06 13:40:00", DeletionStatus = "0"
            }
        };

        foreach (var item in items)
        {
            if (existing.Add(item.ROID)) db.SerRos.Add(item);
        }
    }

    /// <summary>
    /// Nạp đầy đủ hệ sinh thái Loyalty: 12 thẻ hội viên (Crd_Card), 3 hạng thẻ (Mst_CardType),
    /// 14 giao dịch điểm/ưu đãi (Crd_CardTransaction), 8 chương trình ưu đãi (Mst_Program),
    /// 12 điều kiện nâng hạng (Crd_Member), 8 giao dịch chiết khấu, 3 chính sách hạng &amp; 12 dự báo hạng.
    /// </summary>
    private static void SeedLoyaltyAndPrograms(AppDbContext db)
    {
        var existingCards = db.CrdCards.Select(x => x.CardNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var cards = new CrdCardEntity[]
        {
            new() { MemberNo = "MEM20260001", CardNo = "HTC-PLAT-0001", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", CardSourceCode = "HYUNDAIME", PointsInThePeriod = 1520, TotalAmountMember = 95000000, TotalSpentAmountMember = 12000000, Balance = 83000000, PointAvail = 1250, PointTotal = 1520, AmountChTotal = 1250000, CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerIDCardNo = "001085001234", CustomerGender = "M", DateOfBirth = "1985-04-12", CustomerMobile = "0912345678", CustomerAddress = "12 Trần Duy Hưng, Cầu Giấy, Hà Nội", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "005", DistrictName = "Quận Cầu Giấy", PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt", EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HN01", CreateDateTime = "2026-01-02 09:00:00", LogLUDateTime = "2026-09-25 14:00:00", Remark = "Khách hàng VIP năm 2026", DeletionStatus = "0", RegistrationDate = "2026-01-02", PointPurchaseAddCar = 500, PointBonus = 200, QtyVisitAvail = 4 },
            new() { MemberNo = "MEM20260002", CardNo = "HTC-GOLD-0002", CardType = "GOLD", CardTypeName = "Hạng Vàng", CardSourceCode = "DMS", PointsInThePeriod = 840, TotalAmountMember = 48000000, TotalSpentAmountMember = 5000000, Balance = 43000000, PointAvail = 640, PointTotal = 840, AmountChTotal = 640000, CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc", CustomerIDCardNo = "079092004321", CustomerGender = "F", DateOfBirth = "1992-08-20", CustomerMobile = "0988776655", CustomerAddress = "45 Nguyễn Văn Linh, Quận 7, TP.HCM", ProvinceCode = "79", ProvinceName = "TP. Hồ Chí Minh", DistrictCode = "778", DistrictName = "Quận 7", PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid", EffDateStart = "2026-02-01", EffDateEnd = "2027-01-31", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HCM01", CreateDateTime = "2026-02-01 10:00:00", LogLUDateTime = "2026-09-26 11:00:00", Remark = "Hội viên Vàng", DeletionStatus = "0", RegistrationDate = "2026-02-01", PointPurchaseAddCar = 0, PointBonus = 100, QtyVisitAvail = 3 },
            new() { MemberNo = "MEM20260003", CardNo = "HTC-SILV-0003", CardType = "SILVER", CardTypeName = "Hạng Bạc", CardSourceCode = "HYUNDAIME", PointsInThePeriod = 310, TotalAmountMember = 15000000, TotalSpentAmountMember = 1000000, Balance = 14000000, PointAvail = 210, PointTotal = 310, AmountChTotal = 210000, CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", CustomerIDCardNo = "001090005678", CustomerGender = "M", DateOfBirth = "1990-11-05", CustomerMobile = "0903112233", CustomerAddress = "88 Láng Hạ, Đống Đa, Hà Nội", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "006", DistrictName = "Quận Đống Đa", PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp", EffDateStart = "2026-03-01", EffDateEnd = "2027-02-28", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HN01", CreateDateTime = "2026-03-01 08:30:00", LogLUDateTime = "2026-09-27 09:15:00", Remark = "Hội viên mới", DeletionStatus = "0", RegistrationDate = "2026-03-01", PointPurchaseAddCar = 0, PointBonus = 50, QtyVisitAvail = 1 },
            new() { MemberNo = "MEM20260004", CardNo = "HTC-GOLD-0004", CardType = "GOLD", CardTypeName = "Hạng Vàng", CardSourceCode = "HYUNDAIME", PointsInThePeriod = 720, TotalAmountMember = 36000000, TotalSpentAmountMember = 3500000, Balance = 32500000, PointAvail = 590, PointTotal = 720, AmountChTotal = 590000, CustomerCode = "CUS1004", CustomerName = "Phạm Quang Minh", CustomerIDCardNo = "001088002345", CustomerGender = "M", DateOfBirth = "1988-03-14", CustomerMobile = "0913456789", CustomerAddress = "205 Xuân Thủy, Cầu Giấy, Hà Nội", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "005", DistrictName = "Quận Cầu Giấy", PlateNo = "30K-246.80", VIN = "RLUA241BBN0001004", TradeMarkCode = "HYUNDAI", ModelCode = "ACCENT", ModelName = "Hyundai Accent 1.5 AT Đặc biệt", EffDateStart = "2026-02-15", EffDateEnd = "2027-02-14", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HN02", CreateDateTime = "2026-02-15 09:00:00", LogLUDateTime = "2026-09-28 11:00:00", Remark = "Hội viên thân thiết Cầu Giấy", DeletionStatus = "0", RegistrationDate = "2026-02-15", PointPurchaseAddCar = 200, PointBonus = 100, QtyVisitAvail = 3 },
            new() { MemberNo = "MEM20260005", CardNo = "HTC-PLAT-0005", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", CardSourceCode = "DMS", PointsInThePeriod = 1980, TotalAmountMember = 128000000, TotalSpentAmountMember = 18000000, Balance = 110000000, PointAvail = 1650, PointTotal = 1980, AmountChTotal = 1650000, CustomerCode = "CUS1005", CustomerName = "Võ Thị Thanh Hà", CustomerIDCardNo = "048191003456", CustomerGender = "F", DateOfBirth = "1991-06-22", CustomerMobile = "0905223344", CustomerAddress = "112 Nguyễn Hữu Thọ, Hải Châu, Đà Nẵng", ProvinceCode = "48", ProvinceName = "Đà Nẵng", DistrictCode = "492", DistrictName = "Quận Hải Châu", PlateNo = "43A-789.12", VIN = "RLUA241BBN0001005", TradeMarkCode = "HYUNDAI", ModelCode = "PALISADE", ModelName = "Hyundai Palisade Exclusive 7 chỗ", EffDateStart = "2026-01-15", EffDateEnd = "2027-01-14", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.DN01", CreateDateTime = "2026-01-15 10:00:00", LogLUDateTime = "2026-09-29 15:30:00", Remark = "Chủ xe Palisade VIP Đà Nẵng", DeletionStatus = "0", RegistrationDate = "2026-01-15", PointPurchaseAddCar = 800, PointBonus = 250, QtyVisitAvail = 5 },
            new() { MemberNo = "MEM20260006", CardNo = "HTC-PLAT-0006", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", CardSourceCode = "HYUNDAIME", PointsInThePeriod = 1410, TotalAmountMember = 89000000, TotalSpentAmountMember = 9000000, Balance = 80000000, PointAvail = 1190, PointTotal = 1410, AmountChTotal = 1190000, CustomerCode = "CUS1006", CustomerName = "Trương Tấn Phát", CustomerIDCardNo = "079087006543", CustomerGender = "M", DateOfBirth = "1987-09-09", CustomerMobile = "0938667788", CustomerAddress = "78 Xa lộ Hà Nội, TP. Thủ Đức, TP.HCM", ProvinceCode = "79", ProvinceName = "TP. Hồ Chí Minh", DistrictCode = "769", DistrictName = "TP. Thủ Đức", PlateNo = "51L-334.55", VIN = "RLUA241BBN0001006", TradeMarkCode = "HYUNDAI", ModelCode = "IONIQ5", ModelName = "Hyundai IONIQ 5 Prestige", EffDateStart = "2026-01-20", EffDateEnd = "2027-01-19", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HCM01", CreateDateTime = "2026-01-20 14:00:00", LogLUDateTime = "2026-09-30 16:00:00", Remark = "Hội viên tiên phong xe điện IONIQ 5", DeletionStatus = "0", RegistrationDate = "2026-01-20", PointPurchaseAddCar = 600, PointBonus = 200, QtyVisitAvail = 4 },
            new() { MemberNo = "MEM20260007", CardNo = "HTC-GOLD-0007", CardType = "GOLD", CardTypeName = "Hạng Vàng", CardSourceCode = "DMS", PointsInThePeriod = 920, TotalAmountMember = 54000000, TotalSpentAmountMember = 6200000, Balance = 47800000, PointAvail = 780, PointTotal = 920, AmountChTotal = 780000, CustomerCode = "CUS1007", CustomerName = "Bùi Đức Thắng", CustomerIDCardNo = "031086007788", CustomerGender = "M", DateOfBirth = "1986-01-28", CustomerMobile = "0912889900", CustomerAddress = "36 Lê Hồng Phong, Ngô Quyền, Hải Phòng", ProvinceCode = "31", ProvinceName = "Hải Phòng", DistrictCode = "304", DistrictName = "Quận Ngô Quyền", PlateNo = "15A-901.23", VIN = "RLUA241BBN0001007", TradeMarkCode = "HYUNDAI", ModelCode = "CUSTO", ModelName = "Hyundai Custin 2.0T Cao cấp", EffDateStart = "2026-02-10", EffDateEnd = "2027-02-09", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HP01", CreateDateTime = "2026-02-10 08:30:00", LogLUDateTime = "2026-10-01 10:00:00", Remark = "Khách hàng doanh nghiệp Hải Phòng", DeletionStatus = "0", RegistrationDate = "2026-02-10", PointPurchaseAddCar = 300, PointBonus = 120, QtyVisitAvail = 3 },
            new() { MemberNo = "MEM20260008", CardNo = "HTC-SILV-0008", CardType = "SILVER", CardTypeName = "Hạng Bạc", CardSourceCode = "HYUNDAIME", PointsInThePeriod = 260, TotalAmountMember = 12000000, TotalSpentAmountMember = 0, Balance = 12000000, PointAvail = 260, PointTotal = 260, AmountChTotal = 260000, CustomerCode = "CUS1008", CustomerName = "Ngô Thị Mai Phương", CustomerIDCardNo = "001194008899", CustomerGender = "F", DateOfBirth = "1994-12-02", CustomerMobile = "0979445566", CustomerAddress = "18 Hoàng Quốc Việt, Bắc Từ Liêm, Hà Nội", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "021", DistrictName = "Quận Bắc Từ Liêm", PlateNo = "30K-412.79", VIN = "RLUA241BBN0001008", TradeMarkCode = "HYUNDAI", ModelCode = "STARGAZER", ModelName = "Hyundai Stargazer X Cao cấp", EffDateStart = "2026-04-01", EffDateEnd = "2027-03-31", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HN01", CreateDateTime = "2026-04-01 09:00:00", LogLUDateTime = "2026-10-02 12:00:00", Remark = "Hội viên Stargazer", DeletionStatus = "0", RegistrationDate = "2026-04-01", PointPurchaseAddCar = 150, PointBonus = 50, QtyVisitAvail = 1 },
            new() { MemberNo = "MEM20260009", CardNo = "HTC-PLAT-0009", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", CardSourceCode = "DMS", PointsInThePeriod = 1680, TotalAmountMember = 104000000, TotalSpentAmountMember = 14500000, Balance = 89500000, PointAvail = 1420, PointTotal = 1680, AmountChTotal = 1420000, CustomerCode = "CUS1009", CustomerName = "Huỳnh Văn Kiên", CustomerIDCardNo = "079083009911", CustomerGender = "M", DateOfBirth = "1983-07-17", CustomerMobile = "0909114477", CustomerAddress = "210 Cộng Hòa, Tân Bình, TP.HCM", ProvinceCode = "79", ProvinceName = "TP. Hồ Chí Minh", DistrictCode = "766", DistrictName = "Quận Tân Bình", PlateNo = "51H-808.09", VIN = "RLUA241BBN0001009", TradeMarkCode = "HYUNDAI", ModelCode = "ELANTRA", ModelName = "Hyundai Elantra N-Line", EffDateStart = "2026-01-10", EffDateEnd = "2027-01-09", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HCM01", CreateDateTime = "2026-01-10 10:00:00", LogLUDateTime = "2026-10-02 14:00:00", Remark = "Thành viên câu lạc bộ Elantra", DeletionStatus = "0", RegistrationDate = "2026-01-10", PointPurchaseAddCar = 450, PointBonus = 200, QtyVisitAvail = 5 },
            new() { MemberNo = "MEM20260010", CardNo = "HTC-GOLD-0010", CardType = "GOLD", CardTypeName = "Hạng Vàng", CardSourceCode = "HYUNDAIME", PointsInThePeriod = 690, TotalAmountMember = 38500000, TotalSpentAmountMember = 4100000, Balance = 34400000, PointAvail = 540, PointTotal = 690, AmountChTotal = 540000, CustomerCode = "CUS1010", CustomerName = "Đặng Quốc Việt", CustomerIDCardNo = "001091003322", CustomerGender = "M", DateOfBirth = "1991-02-11", CustomerMobile = "0983556677", CustomerAddress = "55 Phạm Hùng, Nam Từ Liêm, Hà Nội", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "019", DistrictName = "Quận Nam Từ Liêm", PlateNo = "30L-118.68", VIN = "RLUA241BBN0001010", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 1.6 Turbo", EffDateStart = "2026-03-10", EffDateEnd = "2027-03-09", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HN02", CreateDateTime = "2026-03-10 11:00:00", LogLUDateTime = "2026-10-03 15:00:00", Remark = "Hội viên Vàng Cầu Giấy", DeletionStatus = "0", RegistrationDate = "2026-03-10", PointPurchaseAddCar = 200, PointBonus = 100, QtyVisitAvail = 2 },
            new() { MemberNo = "MEM20260011", CardNo = "HTC-SILV-0011", CardType = "SILVER", CardTypeName = "Hạng Bạc", CardSourceCode = "HYUNDAIME", PointsInThePeriod = 420, TotalAmountMember = 19500000, TotalSpentAmountMember = 1500000, Balance = 18000000, PointAvail = 350, PointTotal = 420, AmountChTotal = 350000, CustomerCode = "CUS1011", CustomerName = "Lương Thị Thu Thảo", CustomerIDCardNo = "048193004411", CustomerGender = "F", DateOfBirth = "1993-05-30", CustomerMobile = "0914778899", CustomerAddress = "90 Điện Biên Phủ, Thanh Khê, Đà Nẵng", ProvinceCode = "48", ProvinceName = "Đà Nẵng", DistrictCode = "491", DistrictName = "Quận Thanh Khê", PlateNo = "43A-567.89", VIN = "RLUA241BBN0001011", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Đặc biệt", EffDateStart = "2026-04-15", EffDateEnd = "2027-04-14", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.DN01", CreateDateTime = "2026-04-15 08:45:00", LogLUDateTime = "2026-10-04 17:00:00", Remark = "Hội viên Creta Đà Nẵng", DeletionStatus = "0", RegistrationDate = "2026-04-15", PointPurchaseAddCar = 100, PointBonus = 80, QtyVisitAvail = 2 },
            new() { MemberNo = "MEM20260012", CardNo = "HTC-SILV-0012", CardType = "SILVER", CardTypeName = "Hạng Bạc", CardSourceCode = "DMS", PointsInThePeriod = 480, TotalAmountMember = 22000000, TotalSpentAmountMember = 2000000, Balance = 20000000, PointAvail = 390, PointTotal = 480, AmountChTotal = 390000, CustomerCode = "CUS1012", CustomerName = "Hoàng Anh Tuấn", CustomerIDCardNo = "001089005544", CustomerGender = "M", DateOfBirth = "1989-10-08", CustomerMobile = "0945667799", CustomerAddress = "62 Giải Phóng, Hai Bà Trưng, Hà Nội", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "007", DistrictName = "Quận Hai Bà Trưng", PlateNo = "30F-992.11", VIN = "RLUA241BBN0001012", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Prestige", EffDateStart = "2026-05-01", EffDateEnd = "2027-04-30", CardStatus = "ACTIVE", MemberStatus = "ACTIVE", DealerCode = "HTC.HN01", CreateDateTime = "2026-05-01 09:30:00", LogLUDateTime = "2026-10-05 12:00:00", Remark = "Hội viên tích lũy bảo dưỡng", DeletionStatus = "0", RegistrationDate = "2026-05-01", PointPurchaseAddCar = 200, PointBonus = 50, QtyVisitAvail = 2 }
        };
        foreach (var c in cards)
        {
            if (existingCards.Add(c.CardNo)) db.CrdCards.Add(c);
        }

        var existingTypes = db.MstCardTypes.Select(x => x.CardType).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var ct in new MstCardTypeEntity[]
        {
            new() { CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", CreateDateTime = "2025-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00", DeletionStatus = "0", FlagActive = "1" },
            new() { CardType = "GOLD", CardTypeName = "Hạng Vàng", CreateDateTime = "2025-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00", DeletionStatus = "0", FlagActive = "1" },
            new() { CardType = "SILVER", CardTypeName = "Hạng Bạc", CreateDateTime = "2025-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00", DeletionStatus = "0", FlagActive = "1" }
        })
        {
            if (existingTypes.Add(ct.CardType)) db.MstCardTypes.Add(ct);
        }

        // Lưu ý guard GetPointsHistory: PointChTotal > 0 || AmountChTotal != 0 || DiscountAmount != 0
        var existingTx = db.CrdCardTransactions.Select(x => x.AutoId).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var txs = new CrdCardTransactionEntity[]
        {
            new() { AutoId = "TX202609001", RefCode = "RO-HN01-260920", DealPointType = "SERVICE", CardNo = "HTC-PLAT-0001", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", PointChTotal = 350, AmountChTotal = 350000, CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt", CreateDateTime = "2026-09-20 15:00:00", LogLUDateTime = "2026-09-20 15:05:00", DeletionStatus = "0", DealerCode = "HTC.HN01", Email = "cvdv01@vinacore.vn", MemberNo = "MEM20260001", AmountChAfter = 83000000, PointChRankTotal = 350, PointExpiryDTime = "2027-09-20 23:59:59", AmountRef = 3520000, DiscountAmount = 0, QtyPrUsed = 0, QtyBenefitUsed = 0 },
            new() { AutoId = "TX202609002", RefCode = "RO-HCM01-260925", DealPointType = "DISCOUNTRO", CardNo = "HTC-GOLD-0002", CardType = "GOLD", CardTypeName = "Hạng Vàng", PointChTotal = 0, AmountChTotal = -500000, CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc", PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid", CreateDateTime = "2026-09-25 16:20:00", LogLUDateTime = "2026-09-25 16:25:00", DeletionStatus = "0", DealerCode = "HTC.HCM01", Email = "cvdv02@vinacore.vn", MemberNo = "MEM20260002", AmountChAfter = 43000000, PointChRankTotal = 0, PointExpiryDTime = "2027-09-25 23:59:59", AmountRef = 0, DiscountAmount = 500000, QtyPrUsed = 0, QtyBenefitUsed = 0 },
            new() { AutoId = "TX202609003", RefCode = "PRM-HN01-260926", DealPointType = "PRPROGRAM", CardNo = "HTC-PLAT-0001", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", PointChTotal = 50, AmountChTotal = 50000, CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt", CreateDateTime = "2026-09-26 10:00:00", LogLUDateTime = "2026-09-26 10:15:00", DeletionStatus = "0", DealerCode = "HTC.HN01", Email = "cvdv01@vinacore.vn", MemberNo = "MEM20260001", PrProgramCode = "PR-OIL-2026", PrProgramName = "Miễn phí thay lọc dầu động cơ", Qty = 2, QtyPrUsed = 1, QtyBenefitUsed = 1, UsePrmDTime = "2026-09-26 10:10:00" },
            new() { AutoId = "TX202609004", RefCode = "RO-HN02-260927", DealPointType = "SERVICE", CardNo = "HTC-GOLD-0004", CardType = "GOLD", CardTypeName = "Hạng Vàng", PointChTotal = 285, AmountChTotal = 285000, CustomerCode = "CUS1004", CustomerName = "Phạm Quang Minh", PlateNo = "30K-246.80", VIN = "RLUA241BBN0001004", TradeMarkCode = "HYUNDAI", ModelCode = "ACCENT", ModelName = "Hyundai Accent 1.5 AT Đặc biệt", CreateDateTime = "2026-09-27 12:00:00", LogLUDateTime = "2026-09-27 12:05:00", DeletionStatus = "0", DealerCode = "HTC.HN02", Email = "cvdv03@vinacore.vn", MemberNo = "MEM20260004", AmountChAfter = 32500000, PointChRankTotal = 285, PointExpiryDTime = "2027-09-27 23:59:59", AmountRef = 3135000, DiscountAmount = 0 },
            new() { AutoId = "TX202609005", RefCode = "RO-DN01-260928", DealPointType = "SERVICE", CardNo = "HTC-PLAT-0005", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", PointChTotal = 640, AmountChTotal = 640000, CustomerCode = "CUS1005", CustomerName = "Võ Thị Thanh Hà", PlateNo = "43A-789.12", VIN = "RLUA241BBN0001005", TradeMarkCode = "HYUNDAI", ModelCode = "PALISADE", ModelName = "Hyundai Palisade Exclusive 7 chỗ", CreateDateTime = "2026-09-28 15:35:00", LogLUDateTime = "2026-09-28 15:40:00", DeletionStatus = "0", DealerCode = "HTC.DN01", Email = "cvdv02@vinacore.vn", MemberNo = "MEM20260005", AmountChAfter = 110000000, PointChRankTotal = 640, PointExpiryDTime = "2027-09-28 23:59:59", AmountRef = 7040000, DiscountAmount = 0 },
            new() { AutoId = "TX202609006", RefCode = "PRM-DN01-260929", DealPointType = "PRPROGRAM", CardNo = "HTC-PLAT-0005", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", PointChTotal = 100, AmountChTotal = 100000, CustomerCode = "CUS1005", CustomerName = "Võ Thị Thanh Hà", PlateNo = "43A-789.12", VIN = "RLUA241BBN0001005", TradeMarkCode = "HYUNDAI", ModelCode = "PALISADE", ModelName = "Hyundai Palisade Exclusive 7 chỗ", CreateDateTime = "2026-09-29 09:00:00", LogLUDateTime = "2026-09-29 09:10:00", DeletionStatus = "0", DealerCode = "HTC.DN01", Email = "cvdv02@vinacore.vn", MemberNo = "MEM20260005", PrProgramCode = "PR-ALIGN-2026", PrProgramName = "Cân chỉnh thước lái miễn phí", Qty = 1, QtyPrUsed = 1, QtyBenefitUsed = 1, UsePrmDTime = "2026-09-29 09:05:00" },
            new() { AutoId = "TX202609007", RefCode = "RO-HP01-260930", DealPointType = "SERVICE", CardNo = "HTC-GOLD-0007", CardType = "GOLD", CardTypeName = "Hạng Vàng", PointChTotal = 450, AmountChTotal = 450000, CustomerCode = "CUS1007", CustomerName = "Bùi Đức Thắng", PlateNo = "15A-901.23", VIN = "RLUA241BBN0001007", TradeMarkCode = "HYUNDAI", ModelCode = "CUSTO", ModelName = "Hyundai Custin 2.0T Cao cấp", CreateDateTime = "2026-09-30 14:20:00", LogLUDateTime = "2026-09-30 14:25:00", DeletionStatus = "0", DealerCode = "HTC.HP01", Email = "cvdv01@vinacore.vn", MemberNo = "MEM20260007", AmountChAfter = 47800000, PointChRankTotal = 450, PointExpiryDTime = "2027-09-30 23:59:59", AmountRef = 6380000, DiscountAmount = 0 },
            new() { AutoId = "TX202610008", RefCode = "BIRTH-HCM01-261001", DealPointType = "BIRTHDAY", CardNo = "HTC-PLAT-0006", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", PointChTotal = 500, AmountChTotal = 500000, CustomerCode = "CUS1006", CustomerName = "Trương Tấn Phát", PlateNo = "51L-334.55", VIN = "RLUA241BBN0001006", TradeMarkCode = "HYUNDAI", ModelCode = "IONIQ5", ModelName = "Hyundai IONIQ 5 Prestige", CreateDateTime = "2026-10-01 08:00:00", LogLUDateTime = "2026-10-01 08:05:00", DeletionStatus = "0", DealerCode = "HTC.HCM01", Email = "crm@vinacore.vn", MemberNo = "MEM20260006", AmountChAfter = 80000000, PointChRankTotal = 500, PointExpiryDTime = "2027-10-01 23:59:59", PrProgramCode = "BIRTH-2026", PrProgramName = "Quà tặng sinh nhật Bạch Kim", Qty = 1, QtyPrUsed = 1, QtyBenefitUsed = 1, UsePrmDTime = "2026-10-01 08:05:00" },
            new() { AutoId = "TX202610009", RefCode = "RO-HCM01-261002", DealPointType = "SERVICE", CardNo = "HTC-PLAT-0009", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", PointChTotal = 980, AmountChTotal = 980000, CustomerCode = "CUS1009", CustomerName = "Huỳnh Văn Kiên", PlateNo = "51H-808.09", VIN = "RLUA241BBN0001009", TradeMarkCode = "HYUNDAI", ModelCode = "ELANTRA", ModelName = "Hyundai Elantra N-Line", CreateDateTime = "2026-10-02 13:25:00", LogLUDateTime = "2026-10-02 13:30:00", DeletionStatus = "0", DealerCode = "HTC.HCM01", Email = "cvdv02@vinacore.vn", MemberNo = "MEM20260009", AmountChAfter = 89500000, PointChRankTotal = 980, PointExpiryDTime = "2027-10-02 23:59:59", AmountRef = 12320000, DiscountAmount = 0 },
            new() { AutoId = "TX202610010", RefCode = "RO-HCM01-261002-DC", DealPointType = "DISCOUNTRO", CardNo = "HTC-PLAT-0009", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", PointChTotal = 0, AmountChTotal = -1120000, CustomerCode = "CUS1009", CustomerName = "Huỳnh Văn Kiên", PlateNo = "51H-808.09", VIN = "RLUA241BBN0001009", TradeMarkCode = "HYUNDAI", ModelCode = "ELANTRA", ModelName = "Hyundai Elantra N-Line", CreateDateTime = "2026-10-02 13:28:00", LogLUDateTime = "2026-10-02 13:32:00", DeletionStatus = "0", DealerCode = "HTC.HCM01", Email = "cvdv02@vinacore.vn", MemberNo = "MEM20260009", AmountChAfter = 88380000, DiscountAmount = 1120000 },
            new() { AutoId = "TX202610011", RefCode = "RO-DN01-261004", DealPointType = "SERVICE", CardNo = "HTC-SILV-0011", CardType = "SILVER", CardTypeName = "Hạng Bạc", PointChTotal = 210, AmountChTotal = 210000, CustomerCode = "CUS1011", CustomerName = "Lương Thị Thu Thảo", PlateNo = "43A-567.89", VIN = "RLUA241BBN0001011", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Đặc biệt", CreateDateTime = "2026-10-04 16:50:00", LogLUDateTime = "2026-10-04 16:55:00", DeletionStatus = "0", DealerCode = "HTC.DN01", Email = "cvdv02@vinacore.vn", MemberNo = "MEM20260011", AmountChAfter = 18000000, PointChRankTotal = 210, PointExpiryDTime = "2027-10-04 23:59:59", AmountRef = 2310000 },
            new() { AutoId = "TX202610012", RefCode = "RO-HN02-261006", DealPointType = "SERVICE", CardNo = "HTC-SILV-0003", CardType = "SILVER", CardTypeName = "Hạng Bạc", PointChTotal = 295, AmountChTotal = 295000, CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp", CreateDateTime = "2026-10-06 13:45:00", LogLUDateTime = "2026-10-06 13:50:00", DeletionStatus = "0", DealerCode = "HTC.HN02", Email = "cvdv03@vinacore.vn", MemberNo = "MEM20260003", AmountChAfter = 14000000, PointChRankTotal = 295, PointExpiryDTime = "2027-10-06 23:59:59", AmountRef = 3245000 },
            new() { AutoId = "TX202610013", RefCode = "PRM-HN02-261006", DealPointType = "PRPROGRAM", CardNo = "HTC-GOLD-0010", CardType = "GOLD", CardTypeName = "Hạng Vàng", PointChTotal = 80, AmountChTotal = 80000, CustomerCode = "CUS1010", CustomerName = "Đặng Quốc Việt", PlateNo = "30L-118.68", VIN = "RLUA241BBN0001010", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 1.6 Turbo", CreateDateTime = "2026-10-06 15:00:00", LogLUDateTime = "2026-10-06 15:10:00", DeletionStatus = "0", DealerCode = "HTC.HN02", Email = "cvdv03@vinacore.vn", MemberNo = "MEM20260010", PrProgramCode = "PR-AC-2026", PrProgramName = "Khử mùi diệt khuẩn khoang nội thất", Qty = 2, QtyPrUsed = 1, QtyBenefitUsed = 1, UsePrmDTime = "2026-10-06 15:05:00" },
            new() { AutoId = "TX202610014", RefCode = "SALES-HN01-261007", DealPointType = "SALES", CardNo = "HTC-SILV-0012", CardType = "SILVER", CardTypeName = "Hạng Bạc", PointChTotal = 400, AmountChTotal = 400000, CustomerCode = "CUS1012", CustomerName = "Hoàng Anh Tuấn", PlateNo = "30F-992.11", VIN = "RLUA241BBN0001012", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Prestige", CreateDateTime = "2026-10-07 16:40:00", LogLUDateTime = "2026-10-07 16:45:00", DeletionStatus = "0", DealerCode = "HTC.HN01", Email = "sales@vinacore.vn", MemberNo = "MEM20260012", AmountChAfter = 20000000, PointChRankTotal = 400, PointExpiryDTime = "2027-10-07 23:59:59", AmountRef = 1265000000 }
        };
        foreach (var tx in txs)
        {
            if (existingTx.Add(tx.AutoId)) db.CrdCardTransactions.Add(tx);
        }

        var existingProgs = db.MstPrograms.Select(x => x.ProgramCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var p in new MstProgramEntity[]
        {
            new() { ProgramCode = "BIRTH-2026", ProgramName = "Quà tặng sinh nhật Bạch Kim", ProgramDesc = "Tặng 500 điểm và voucher bảo dưỡng sinh nhật", DealPointType = "BIRTHDAY", CardType = "PLATINUM", ProgramType = "BIRTHDAY", Qty = 0, Point = 500, AmountUnit = 1000, EffDateStart = "2026-01-01", EffDateEnd = "2100-01-01", FlagActive = "1", DealerCode = "HTC.HN01", DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-10 08:00:00", PointRatio = 0.5, DiscountRate = 0, Unit = "", VoucherExpireDays = 30, ModelCode = "ALL" },
            new() { ProgramCode = "SV-PLAT-2026", ProgramName = "Chiết khấu dịch vụ Bạch Kim", ProgramDesc = "Chiết khấu 10% công bảo dưỡng & tích điểm dịch vụ", DealPointType = "SERVICE", CardType = "PLATINUM", ProgramType = "SERVICE", Qty = 0, Point = 0, AmountUnit = 1000, EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", FlagActive = "1", DealerCode = "HTC.HN01", DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-12 09:00:00", PointRatio = 0.15, DiscountRate = 10, Unit = "", VoucherExpireDays = 0, ModelCode = "TUCSON" },
            new() { ProgramCode = "PR-OIL-2026", ProgramName = "Miễn phí thay lọc dầu động cơ", ProgramDesc = "Tặng 2 lần thay lọc dầu miễn phí mỗi năm", DealPointType = "PRPROGRAM", CardType = "PLATINUM", ProgramType = "PRPROGRAM", Qty = 2, Point = 0, AmountUnit = 100, EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", FlagActive = "1", DealerCode = "HTC.HN01", DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 10:00:00", PointRatio = 0.01, DiscountRate = 0, Unit = "Lần", VoucherExpireDays = 0, ModelCode = "ALL" },
            new() { ProgramCode = "SV-GOLD-2026", ProgramName = "Chiết khấu dịch vụ Hạng Vàng", ProgramDesc = "Giảm 5% phụ tùng & công bảo dưỡng định kỳ", DealPointType = "SERVICE", CardType = "GOLD", ProgramType = "SERVICE", Qty = 0, Point = 0, AmountUnit = 1000, EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", FlagActive = "1", DealerCode = "HTC.HCM01", DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-16 09:00:00", PointRatio = 0.10, DiscountRate = 5, Unit = "", VoucherExpireDays = 0, ModelCode = "ALL" },
            new() { ProgramCode = "PR-ALIGN-2026", ProgramName = "Cân chỉnh thước lái miễn phí", ProgramDesc = "Ưu đãi 1 lần kiểm tra & cân chỉnh thước lái 3D", DealPointType = "PRPROGRAM", CardType = "PLATINUM", ProgramType = "PRPROGRAM", Qty = 1, Point = 0, AmountUnit = 100, EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", FlagActive = "1", DealerCode = "HTC.DN01", DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-18 10:00:00", PointRatio = 0.01, DiscountRate = 0, Unit = "Lần", VoucherExpireDays = 0, ModelCode = "PALISADE" },
            new() { ProgramCode = "PR-AC-2026", ProgramName = "Khử mùi diệt khuẩn khoang nội thất", ProgramDesc = "Áp dụng cho hội viên Vàng & Bạch Kim đặt hẹn HyundaiMe", DealPointType = "PRPROGRAM", CardType = "GOLD", ProgramType = "PRPROGRAM", Qty = 2, Point = 0, AmountUnit = 100, EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", FlagActive = "1", DealerCode = "HTC.HN02", DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-20 08:30:00", PointRatio = 0.01, DiscountRate = 0, Unit = "Lần", VoucherExpireDays = 0, ModelCode = "ALL" },
            new() { ProgramCode = "SALES-EV-2026", ProgramName = "Ưu đãi điểm mua xe điện IONIQ 5", ProgramDesc = "Tặng 600 điểm thưởng khi bàn giao xe thuần điện Hyundai", DealPointType = "SALES", CardType = "PLATINUM", ProgramType = "SALES", Qty = 1, Point = 600, AmountUnit = 1000, EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", FlagActive = "1", DealerCode = "HTC.HCM01", DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-22 11:00:00", PointRatio = 0.60, DiscountRate = 0, Unit = "Điểm", VoucherExpireDays = 60, ModelCode = "IONIQ5" },
            new() { ProgramCode = "BIRTH-GOLD-2026", ProgramName = "Quà tặng sinh nhật Hạng Vàng", ProgramDesc = "Tặng 250 điểm thưởng tháng sinh nhật hội viên", DealPointType = "BIRTHDAY", CardType = "GOLD", ProgramType = "BIRTHDAY", Qty = 0, Point = 250, AmountUnit = 1000, EffDateStart = "2026-01-01", EffDateEnd = "2100-01-01", FlagActive = "1", DealerCode = "HTC.HN01", DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-25 08:00:00", PointRatio = 0.25, DiscountRate = 0, Unit = "", VoucherExpireDays = 30, ModelCode = "ALL" }
        })
        {
            if (existingProgs.Add(p.ProgramCode)) db.MstPrograms.Add(p);
        }

        var existingMembers = db.CrdMembers.Select(x => x.MemberNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var c in cards)
        {
            if (existingMembers.Add(c.MemberNo))
            {
                db.CrdMembers.Add(new CrdMemberEntity
                {
                    MemberNo = c.MemberNo,
                    DLCode = c.DealerCode ?? "HTC.HN01",
                    CardNo = c.CardNo,
                    CardType = c.CardType,
                    QtyVisitAvail = c.QtyVisitAvail,
                    PointAvail = c.PointsInThePeriod,
                    MaxServicesInThePeriod = c.CardType == "PLATINUM" ? 6 : c.CardType == "GOLD" ? 4 : 2,
                    MaxPointsInThePeriod = c.CardType == "PLATINUM" ? 2000 : c.CardType == "GOLD" ? 1200 : 600,
                    LogLUDateTime = c.LogLUDateTime
                });
            }
        }

        var existingDc = db.CrdMemberDiscountTransactions.Select(x => x.AutoId).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var dc in new CrdMemberDiscountTransactionEntity[]
        {
            new() { AutoId = "DC202609001", RefNo = "RO-HN01-260920", DLCode = "HTC.HN01", MemberNo = "MEM20260001", CardNo = "HTC-PLAT-0001", CardTypeUse = "PLATINUM", CardTypeName = "Hạng Bạch Kim", DealPointType = "DISCOUNTRO", PolicyCode = "SV-PLAT-2026", PolicyDiscountRate = 10, AmountForDC = 3200000, PointChTotal = 320000, MemberName = "Nguyễn Văn An", PlateNo = "30G-123.45", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", CreateDate = "2026-09-20 14:35:00", LogLUDateTime = "2026-09-20 14:40:00" },
            new() { AutoId = "DC202609002", RefNo = "RO-HCM01-260925", DLCode = "HTC.HCM01", MemberNo = "MEM20260002", CardNo = "HTC-GOLD-0002", CardTypeUse = "GOLD", CardTypeName = "Hạng Vàng", DealPointType = "DISCOUNTRO", PolicyCode = "SV-GOLD-2026", PolicyDiscountRate = 5, AmountForDC = 5000000, PointChTotal = 250000, MemberName = "Lê Thị Bích Ngọc", PlateNo = "51K-678.90", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", CreateDate = "2026-09-25 16:05:00", LogLUDateTime = "2026-09-25 16:10:00" },
            new() { AutoId = "DC202609003", RefNo = "RO-HN02-260927", DLCode = "HTC.HN02", MemberNo = "MEM20260004", CardNo = "HTC-GOLD-0004", CardTypeUse = "GOLD", CardTypeName = "Hạng Vàng", DealPointType = "DISCOUNTRO", PolicyCode = "SV-GOLD-2026", PolicyDiscountRate = 5, AmountForDC = 2850000, PointChTotal = 142500, MemberName = "Phạm Quang Minh", PlateNo = "30K-246.80", TradeMarkCode = "HYUNDAI", ModelCode = "ACCENT", CreateDate = "2026-09-27 11:45:00", LogLUDateTime = "2026-09-27 11:50:00" },
            new() { AutoId = "DC202609004", RefNo = "RO-DN01-260928", DLCode = "HTC.DN01", MemberNo = "MEM20260005", CardNo = "HTC-PLAT-0005", CardTypeUse = "PLATINUM", CardTypeName = "Hạng Bạch Kim", DealPointType = "DISCOUNTRO", PolicyCode = "SV-PLAT-2026", PolicyDiscountRate = 10, AmountForDC = 6400000, PointChTotal = 640000, MemberName = "Võ Thị Thanh Hà", PlateNo = "43A-789.12", TradeMarkCode = "HYUNDAI", ModelCode = "PALISADE", CreateDate = "2026-09-28 15:25:00", LogLUDateTime = "2026-09-28 15:30:00" },
            new() { AutoId = "DC202609005", RefNo = "RO-HP01-260930", DLCode = "HTC.HP01", MemberNo = "MEM20260007", CardNo = "HTC-GOLD-0007", CardTypeUse = "GOLD", CardTypeName = "Hạng Vàng", DealPointType = "DISCOUNTRO", PolicyCode = "SV-GOLD-2026", PolicyDiscountRate = 5, AmountForDC = 5800000, PointChTotal = 290000, MemberName = "Bùi Đức Thắng", PlateNo = "15A-901.23", TradeMarkCode = "HYUNDAI", ModelCode = "CUSTO", CreateDate = "2026-09-30 14:10:00", LogLUDateTime = "2026-09-30 14:15:00" },
            new() { AutoId = "DC202610006", RefNo = "RO-HCM01-261002", DLCode = "HTC.HCM01", MemberNo = "MEM20260009", CardNo = "HTC-PLAT-0009", CardTypeUse = "PLATINUM", CardTypeName = "Hạng Bạch Kim", DealPointType = "DISCOUNTRO", PolicyCode = "SV-PLAT-2026", PolicyDiscountRate = 10, AmountForDC = 11200000, PointChTotal = 1120000, MemberName = "Huỳnh Văn Kiên", PlateNo = "51H-808.09", TradeMarkCode = "HYUNDAI", ModelCode = "ELANTRA", CreateDate = "2026-10-02 13:15:00", LogLUDateTime = "2026-10-02 13:20:00" },
            new() { AutoId = "DC202610007", RefNo = "RO-DN01-261004", DLCode = "HTC.DN01", MemberNo = "MEM20260011", CardNo = "HTC-SILV-0011", CardTypeUse = "SILVER", CardTypeName = "Hạng Bạc", DealPointType = "DISCOUNTRO", PolicyCode = "SV-SILV-2026", PolicyDiscountRate = 3, AmountForDC = 2100000, PointChTotal = 63000, MemberName = "Lương Thị Thu Thảo", PlateNo = "43A-567.89", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", CreateDate = "2026-10-04 16:40:00", LogLUDateTime = "2026-10-04 16:45:00" },
            new() { AutoId = "DC202610008", RefNo = "RO-HN02-261006", DLCode = "HTC.HN02", MemberNo = "MEM20260003", CardNo = "HTC-SILV-0003", CardTypeUse = "SILVER", CardTypeName = "Hạng Bạc", DealPointType = "DISCOUNTRO", PolicyCode = "SV-SILV-2026", PolicyDiscountRate = 3, AmountForDC = 2950000, PointChTotal = 88500, MemberName = "Đỗ Hoàng Long", PlateNo = "30H-555.66", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", CreateDate = "2026-10-06 13:35:00", LogLUDateTime = "2026-10-06 13:40:00" }
        })
        {
            if (existingDc.Add(dc.AutoId)) db.CrdMemberDiscountTransactions.Add(dc);
        }

        var existingRp = db.MstRankPolicies.Select(x => x.RankPolicyCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var rp in new MstRankPolicyEntity[]
        {
            new() { RankPolicyCode = "RP-PLAT-2026", DLCode = "HTC.HN01", CardType = "PLATINUM", Value = 50000000, PointUpBegin = 1200, QtyVisitUpBegin = 4, PointKeepBegin = 800, QtyVisitKeepBegin = 2, QtyMonth = 12, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00" },
            new() { RankPolicyCode = "RP-GOLD-2026", DLCode = "HTC.HN01", CardType = "GOLD", Value = 20000000, PointUpBegin = 600, QtyVisitUpBegin = 2, PointKeepBegin = 400, QtyVisitKeepBegin = 1, QtyMonth = 12, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00" },
            new() { RankPolicyCode = "RP-SILV-2026", DLCode = "HTC.HN01", CardType = "SILVER", Value = 5000000, PointUpBegin = 100, QtyVisitUpBegin = 1, PointKeepBegin = 50, QtyVisitKeepBegin = 1, QtyMonth = 12, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00" }
        })
        {
            if (existingRp.Add(rp.RankPolicyCode)) db.MstRankPolicies.Add(rp);
        }

        var existingRank = db.CrdCardCalcRanks.Select(x => x.MemberNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var c in cards)
        {
            if (existingRank.Add(c.MemberNo))
            {
                var expect = c.CardType == "GOLD" && c.PointsInThePeriod >= 800 ? "PLATINUM"
                    : c.CardType == "SILVER" && c.PointsInThePeriod >= 400 ? "GOLD"
                    : c.CardType;
                db.CrdCardCalcRanks.Add(new CrdCardCalcRankEntity
                {
                    MemberNo = c.MemberNo,
                    CardNo = c.CardNo,
                    CardType = c.CardType,
                    CardTypeName = c.CardTypeName,
                    CardSourceCode = c.CardSourceCode,
                    PointCardRank = c.PointsInThePeriod,
                    QtyVisitAvail = c.QtyVisitAvail,
                    EffDateStart = c.EffDateStart,
                    EffDateEnd = c.EffDateEnd,
                    CardStatus = c.CardStatus,
                    MemberStatus = c.MemberStatus,
                    DLCodeRegis = c.DealerCode,
                    CardTypeUseExpect = expect,
                    RankActionType = "",
                    QtyVisitUpBegin = c.CardType == "SILVER" ? 2 : 4,
                    PointUpBegin = c.CardType == "SILVER" ? 600 : 1200,
                    QtyVisitKeepBegin = c.CardType == "SILVER" ? 1 : 2,
                    PointKeepBegin = c.CardType == "SILVER" ? 200 : 600,
                    LogLUDateTime = c.LogLUDateTime
                });
            }
        }
    }

    /// <summary>
    /// Nạp 12 hồ sơ đăng ký hội viên HyundaiMe (Req_MemberRegister) kèm 3 nhóm tệp đính kèm (ID / VEHICLE / OTHER).
    /// Bản ghi đầu tiên giữ trạng thái PENDING để đảm bảo tương thích với toàn bộ test kiểm duyệt.
    /// </summary>
    private static void SeedMemberRegistrations(AppDbContext db)
    {
        var existingRegs = db.ReqMemberRegisters.Select(x => x.ReqMemberRegisterCodeSys).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var existingAttach = db.ReqMemberRegisterAttachFiles.Select(x => x.ReqMemberRegisterCodeSys).ToHashSet(StringComparer.OrdinalIgnoreCase);

        var regs = new ReqMemberRegisterEntity[]
        {
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HN01.00001", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0001", ReqMemberRegisterCodeOS = "MMP202609250001", DLCodeRegis = "HTC.HN01", RegisterDate = "2026-09-25", VIN = "RLUA241BBN0001099", CarNo = "30K-999.88", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Palisade", CustomerName = "Trần Thị Minh Châu", CustomerPhoneNo = "0919888777", CustomerDateOfBirth = "1988-05-19", CustomerIDNo = "001188009988", CustomerEmail = "minhchau@example.com", CustomerAddress = "105 Nguyễn Chí Thanh, Đống Đa, Hà Nội", GenderCode = "F", GenderName = "Nữ", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "006", DistrictName = "Quận Đống Đa", MemberNoIntro = "MEM20260001", FlagIsSyncDMS = "0", CreateDTimeUTC = "2026-09-25 03:00:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-09-25 03:00:00", LUBy = "SA.OS.HM", ReqMemberRegisterStatus = "PENDING", Remark = "Đăng ký qua ứng dụng HyundaiMe", LogLUDTimeUTC = "2026-09-25 03:00:00", LogLUBy = "SA.OS.HM" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HCM01.00002", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0002", ReqMemberRegisterCodeOS = "MMP202609260002", DLCodeRegis = "HTC.HCM01", RegisterDate = "2026-09-26", VIN = "RLUA241BBN0001102", CarNo = "51K-771.22", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Santa Fe Hybrid", CustomerName = "Nguyễn Hoàng Bảo", CustomerPhoneNo = "0908123456", CustomerDateOfBirth = "1990-02-14", CustomerIDNo = "079090002211", CustomerEmail = "hoangbao@example.com", CustomerAddress = "28 Nguyễn Thị Thập, Quận 7, TP.HCM", GenderCode = "M", GenderName = "Nam", ProvinceCode = "79", ProvinceName = "TP. Hồ Chí Minh", DistrictCode = "778", DistrictName = "Quận 7", MemberNoIntro = "MEM20260002", FlagIsSyncDMS = "1", SyncDMSDTime = "2026-09-26 09:00:00", CreateDTimeUTC = "2026-09-26 02:15:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-09-26 09:00:00", LUBy = "CVDV02", ApproveDTimeUTC = "2026-09-26 08:30:00", ApproveBy = "CVDV02", ReqMemberRegisterStatus = "FINISH", Remark = "Hoàn thành yêu cầu", LogLUDTimeUTC = "2026-09-26 09:00:00", LogLUBy = "CVDV02" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HN02.00003", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0003", ReqMemberRegisterCodeOS = "MMP202609270003", DLCodeRegis = "HTC.HN02", RegisterDate = "2026-09-27", VIN = "RLUA241BBN0001103", CarNo = "30L-345.12", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Tucson 2.0 Đặc biệt", CustomerName = "Lê Minh Đức", CustomerPhoneNo = "0975334455", CustomerDateOfBirth = "1986-11-08", CustomerIDNo = "001086003344", CustomerEmail = "minhduc@example.com", CustomerAddress = "14 Trần Thái Tông, Cầu Giấy, Hà Nội", GenderCode = "M", GenderName = "Nam", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "005", DistrictName = "Quận Cầu Giấy", MemberNoIntro = "MEM20260004", FlagIsSyncDMS = "0", CreateDTimeUTC = "2026-09-27 04:00:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-09-27 08:20:00", LUBy = "CVDV03", ApproveDTimeUTC = "2026-09-27 08:20:00", ApproveBy = "CVDV03", ReqMemberRegisterStatus = "APPROVE", Remark = "Xử lý yêu cầu", LogLUDTimeUTC = "2026-09-27 08:20:00", LogLUBy = "CVDV03" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.DN01.00004", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0004", ReqMemberRegisterCodeOS = "MMP202609280004", DLCodeRegis = "HTC.DN01", RegisterDate = "2026-09-28", VIN = "RLUA241BBN0001104", CarNo = "43A-612.34", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Creta Cao cấp", CustomerName = "Phan Ngọc Ánh", CustomerPhoneNo = "0905889977", CustomerDateOfBirth = "1995-03-25", CustomerIDNo = "048195007788", CustomerEmail = "ngocanh@example.com", CustomerAddress = "66 Lê Duẩn, Hải Châu, Đà Nẵng", GenderCode = "F", GenderName = "Nữ", ProvinceCode = "48", ProvinceName = "Đà Nẵng", DistrictCode = "492", DistrictName = "Quận Hải Châu", MemberNoIntro = "MEM20260005", FlagIsSyncDMS = "1", SyncDMSDTime = "2026-09-28 11:00:00", CreateDTimeUTC = "2026-09-28 03:30:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-09-28 11:00:00", LUBy = "CVDV02", ApproveDTimeUTC = "2026-09-28 10:15:00", ApproveBy = "CVDV02", ReqMemberRegisterStatus = "FINISH", Remark = "Hoàn thành yêu cầu", LogLUDTimeUTC = "2026-09-28 11:00:00", LogLUBy = "CVDV02" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HP01.00005", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0005", ReqMemberRegisterCodeOS = "MMP202609290005", DLCodeRegis = "HTC.HP01", RegisterDate = "2026-09-29", VIN = "RLUA241BBN0001105", CarNo = "15A-882.19", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Custin 2.0T", CustomerName = "Vũ Hải Nam", CustomerPhoneNo = "0912776655", CustomerDateOfBirth = "1984-07-02", CustomerIDNo = "031084006655", CustomerEmail = "hainam@example.com", CustomerAddress = "120 Lạch Tray, Ngô Quyền, Hải Phòng", GenderCode = "M", GenderName = "Nam", ProvinceCode = "31", ProvinceName = "Hải Phòng", DistrictCode = "304", DistrictName = "Quận Ngô Quyền", MemberNoIntro = "MEM20260007", FlagIsSyncDMS = "0", CreateDTimeUTC = "2026-09-29 05:00:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-09-29 05:00:00", LUBy = "SA.OS.HM", ReqMemberRegisterStatus = "PENDING", Remark = "Chờ xác minh đăng ký xe", LogLUDTimeUTC = "2026-09-29 05:00:00", LogLUBy = "SA.OS.HM" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HCM01.00006", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0006", ReqMemberRegisterCodeOS = "MMP202609300006", DLCodeRegis = "HTC.HCM01", RegisterDate = "2026-09-30", VIN = "RLUA241BBN0001106", CarNo = "51K-915.40", TradeMarkName = "HYUNDAI", ModelName = "Hyundai IONIQ 5 Prestige", CustomerName = "Đinh Thị Kim Chi", CustomerPhoneNo = "0937445566", CustomerDateOfBirth = "1992-09-12", CustomerIDNo = "079192008811", CustomerEmail = "kimchi@example.com", CustomerAddress = "35 Thảo Điền, TP. Thủ Đức, TP.HCM", GenderCode = "F", GenderName = "Nữ", ProvinceCode = "79", ProvinceName = "TP. Hồ Chí Minh", DistrictCode = "769", DistrictName = "TP. Thủ Đức", MemberNoIntro = "MEM20260006", FlagIsSyncDMS = "0", CreateDTimeUTC = "2026-09-30 06:20:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-09-30 09:40:00", LUBy = "CVDV02", ApproveDTimeUTC = "2026-09-30 09:40:00", ApproveBy = "CVDV02", ReqMemberRegisterStatus = "APPROVE", Remark = "Xử lý yêu cầu", LogLUDTimeUTC = "2026-09-30 09:40:00", LogLUBy = "CVDV02" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HN01.00007", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0007", ReqMemberRegisterCodeOS = "MMP202610010007", DLCodeRegis = "HTC.HN01", RegisterDate = "2026-10-01", VIN = "RLUA241BBN0001107", CarNo = "30M-102.68", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Accent 1.5 AT", CustomerName = "Tạ Quang Huy", CustomerPhoneNo = "0982113355", CustomerDateOfBirth = "1996-01-18", CustomerIDNo = "001096001122", CustomerEmail = "quanghuy@example.com", CustomerAddress = "240 Minh Khai, Hai Bà Trưng, Hà Nội", GenderCode = "M", GenderName = "Nam", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "007", DistrictName = "Quận Hai Bà Trưng", MemberNoIntro = "", FlagIsSyncDMS = "1", SyncDMSDTime = "2026-10-01 14:15:00", CreateDTimeUTC = "2026-10-01 07:10:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-10-01 14:15:00", LUBy = "CVDV01", ApproveDTimeUTC = "2026-10-01 10:00:00", ApproveBy = "CVDV01", ReqMemberRegisterStatus = "FINISH", Remark = "Hoàn thành yêu cầu", LogLUDTimeUTC = "2026-10-01 14:15:00", LogLUBy = "CVDV01" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HN02.00008", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0008", ReqMemberRegisterCodeOS = "MMP202610020008", DLCodeRegis = "HTC.HN02", RegisterDate = "2026-10-02", VIN = "RLUA241BBN0001108", CarNo = "30K-654.32", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Stargazer X", CustomerName = "Nguyễn Thị Hồng Nhung", CustomerPhoneNo = "0966224488", CustomerDateOfBirth = "1991-12-09", CustomerIDNo = "001191004499", CustomerEmail = "hongnhung@example.com", CustomerAddress = "92 Hồ Tùng Mậu, Cầu Giấy, Hà Nội", GenderCode = "F", GenderName = "Nữ", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "005", DistrictName = "Quận Cầu Giấy", MemberNoIntro = "MEM20260008", FlagIsSyncDMS = "0", CreateDTimeUTC = "2026-10-02 04:45:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-10-02 04:45:00", LUBy = "SA.OS.HM", ReqMemberRegisterStatus = "PENDING", Remark = "Đăng ký hội viên mới qua app", LogLUDTimeUTC = "2026-10-02 04:45:00", LogLUBy = "SA.OS.HM" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HCM01.00009", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0009", ReqMemberRegisterCodeOS = "MMP202610030009", DLCodeRegis = "HTC.HCM01", RegisterDate = "2026-10-03", VIN = "RLUA241BBN0001109", CarNo = "51H-449.01", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Elantra N-Line", CustomerName = "Cao Minh Triết", CustomerPhoneNo = "0903998811", CustomerDateOfBirth = "1989-04-04", CustomerIDNo = "079089003377", CustomerEmail = "minhtriet@example.com", CustomerAddress = "180 Điện Biên Phủ, Bình Thạnh, TP.HCM", GenderCode = "M", GenderName = "Nam", ProvinceCode = "79", ProvinceName = "TP. Hồ Chí Minh", DistrictCode = "765", DistrictName = "Quận Bình Thạnh", MemberNoIntro = "MEM20260009", FlagIsSyncDMS = "0", CreateDTimeUTC = "2026-10-03 08:10:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-10-03 10:20:00", LUBy = "CVDV02", CancelDTimeUTC = "2026-10-03 10:20:00", CancelBy = "CVDV02", ReqMemberRegisterStatus = "CANCEL", Remark = "Từ chối YC", LogLUDTimeUTC = "2026-10-03 10:20:00", LogLUBy = "CVDV02" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.DN01.00010", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0010", ReqMemberRegisterCodeOS = "MMP202610040010", DLCodeRegis = "HTC.DN01", RegisterDate = "2026-10-04", VIN = "RLUA241BBN0001110", CarNo = "43A-773.25", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Tucson 1.6 Turbo", CustomerName = "Trần Văn Hải", CustomerPhoneNo = "0914552233", CustomerDateOfBirth = "1985-08-15", CustomerIDNo = "048085005566", CustomerEmail = "vanhai@example.com", CustomerAddress = "25 Ngô Quyền, Sơn Trà, Đà Nẵng", GenderCode = "M", GenderName = "Nam", ProvinceCode = "48", ProvinceName = "Đà Nẵng", DistrictCode = "493", DistrictName = "Quận Sơn Trà", MemberNoIntro = "MEM20260011", FlagIsSyncDMS = "1", SyncDMSDTime = "2026-10-04 16:00:00", CreateDTimeUTC = "2026-10-04 07:30:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-10-04 16:00:00", LUBy = "CVDV02", ApproveDTimeUTC = "2026-10-04 11:00:00", ApproveBy = "CVDV02", ReqMemberRegisterStatus = "FINISH", Remark = "Hoàn thành yêu cầu", LogLUDTimeUTC = "2026-10-04 16:00:00", LogLUBy = "CVDV02" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HN01.00011", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0011", ReqMemberRegisterCodeOS = "MMP202610050011", DLCodeRegis = "HTC.HN01", RegisterDate = "2026-10-05", VIN = "RLUA241BBN0001111", CarNo = "30K-828.39", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Santa Fe Calligraphy", CustomerName = "Đoàn Thanh Bình", CustomerPhoneNo = "0989332211", CustomerDateOfBirth = "1982-10-21", CustomerIDNo = "001082009944", CustomerEmail = "thanhbinh@example.com", CustomerAddress = "11 Nguyễn Trãi, Thanh Xuân, Hà Nội", GenderCode = "M", GenderName = "Nam", ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "009", DistrictName = "Quận Thanh Xuân", MemberNoIntro = "MEM20260001", FlagIsSyncDMS = "0", CreateDTimeUTC = "2026-10-05 09:15:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-10-05 11:45:00", LUBy = "CVDV01", ApproveDTimeUTC = "2026-10-05 11:45:00", ApproveBy = "CVDV01", ReqMemberRegisterStatus = "APPROVE", Remark = "Xử lý yêu cầu", LogLUDTimeUTC = "2026-10-05 11:45:00", LogLUBy = "CVDV01" },
            new() { ReqMemberRegisterCodeSys = "RQMEMRGCS.HP01.00012", NetworkID = "6403834000", OrgID = "6403834000", ReqMemberRegisterCode = "DKHV-2026-0012", ReqMemberRegisterCodeOS = "MMP202610060012", DLCodeRegis = "HTC.HP01", RegisterDate = "2026-10-06", VIN = "RLUA241BBN0001112", CarNo = "15A-945.67", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Creta Đặc biệt", CustomerName = "Nguyễn Thu Trang", CustomerPhoneNo = "0917884422", CustomerDateOfBirth = "1994-06-11", CustomerIDNo = "031194002288", CustomerEmail = "thutrang@example.com", CustomerAddress = "48 Tô Hiệu, Lê Chân, Hải Phòng", GenderCode = "F", GenderName = "Nữ", ProvinceCode = "31", ProvinceName = "Hải Phòng", DistrictCode = "305", DistrictName = "Quận Lê Chân", MemberNoIntro = "MEM20260007", FlagIsSyncDMS = "0", CreateDTimeUTC = "2026-10-06 10:00:00", CreateBy = "SA.OS.HM", LUDTimeUTC = "2026-10-06 10:00:00", LUBy = "SA.OS.HM", ReqMemberRegisterStatus = "PENDING", Remark = "Chờ đại lý Hải Phòng duyệt hồ sơ", LogLUDTimeUTC = "2026-10-06 10:00:00", LogLUBy = "SA.OS.HM" }
        };

        foreach (var reg in regs)
        {
            if (existingRegs.Add(reg.ReqMemberRegisterCodeSys)) db.ReqMemberRegisters.Add(reg);
            if (existingAttach.Add(reg.ReqMemberRegisterCodeSys))
            {
                db.ReqMemberRegisterAttachFiles.AddRange(
                    new ReqMemberRegisterAttachFileEntity
                    {
                        ReqMemberRegisterCodeSys = reg.ReqMemberRegisterCodeSys,
                        AttachCategory = "ID", Idx = 1, NetworkID = "6403834000", OrgID = "6403834000",
                        FileType = "IMAGE", FileName = $"cccd_{reg.ReqMemberRegisterCode}.jpg",
                        FilePath = $"/uploads/id/{reg.ReqMemberRegisterCode}_cccd.jpg",
                        LogLUDTimeUTC = reg.LogLUDTimeUTC, LogLUBy = reg.LogLUBy
                    },
                    new ReqMemberRegisterAttachFileEntity
                    {
                        ReqMemberRegisterCodeSys = reg.ReqMemberRegisterCodeSys,
                        AttachCategory = "VEHICLE", Idx = 1, NetworkID = "6403834000", OrgID = "6403834000",
                        FileType = "IMAGE", FileName = $"dang_ky_xe_{reg.CarNo}.jpg",
                        FilePath = $"/uploads/vehicle/{reg.ReqMemberRegisterCode}_dkx.jpg",
                        LogLUDTimeUTC = reg.LogLUDTimeUTC, LogLUBy = reg.LogLUBy
                    },
                    new ReqMemberRegisterAttachFileEntity
                    {
                        ReqMemberRegisterCodeSys = reg.ReqMemberRegisterCodeSys,
                        AttachCategory = "OTHER", Idx = 1, NetworkID = "6403834000", OrgID = "6403834000",
                        FileType = "PDF", FileName = $"phieu_xac_nhan_{reg.ReqMemberRegisterCode}.pdf",
                        FilePath = $"/uploads/other/{reg.ReqMemberRegisterCode}_xacnhan.pdf",
                        LogLUDTimeUTC = reg.LogLUDTimeUTC, LogLUBy = reg.LogLUBy
                    }
                );
            }
        }
    }

    /// <summary>
    /// Nạp danh mục Showroom Hyundai (9 dòng xe, 12 phiên bản, thông số kỹ thuật, màu 360°),
    /// 5 khu vực trước bạ, 5 khoản phí lăn bánh và 12 bài viết tin tức Web/Tablet.
    /// </summary>
    private static void SeedShowroomAndNews(AppDbContext db)
    {
        var existingWebNews = db.HtcWebNews.Select(x => x.Title).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var n in new HtcWebNewsEntity[]
        {
            new() { Title = "Hyundai Thành Công ra mắt Santa Fe thế hệ mới 2026", Description = "Thiết kế vuông vức đột phá cùng động cơ Hybrid tiết kiệm nhiên liệu.", TypeId = 1, Type = "Tin sản phẩm", DealerCode = "HTC", DealerName = "Hyundai Thành Công Việt Nam", Content = "<p>Hyundai Santa Fe 2026 chính thức mở bán tại hệ thống đại lý toàn quốc.</p>", Image = "/images/news/santafe-2026.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-10 08:00:00", LogLUDateTime = "2026-09-10 09:00:00", PublishDateTime = "2026-09-10 10:00:00" },
            new() { Title = "Ưu đãi bảo dưỡng mùa thu 2026 — giảm 15% phụ tùng chính hãng", Description = "Áp dụng cho toàn bộ hội viên HyundaiMe đặt hẹn trước qua ứng dụng.", TypeId = 2, Type = "Khuyến mãi dịch vụ", DealerCode = "HTC.HN01", DealerName = "Hyundai Giải Phóng", Content = "<p>Đặt lịch bảo dưỡng qua MiniMobile nhận ngay ưu đãi 15%.</p>", Image = "/images/news/service-autumn.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-20 08:00:00", LogLUDateTime = "2026-09-20 09:00:00", PublishDateTime = "2026-09-20 10:00:00" },
            new() { Title = "Trải nghiệm lái thử xe điện Hyundai IONIQ 5 tại Hà Nội & TP.HCM", Description = "Chuỗi sự kiện lái thử công nghệ sạc siêu nhanh 800V cùng nhiều quà tặng hội viên.", TypeId = 1, Type = "Sự kiện", DealerCode = "HTC.HCM01", DealerName = "Hyundai Đông Sài Gòn", Content = "<p>Đăng ký trải nghiệm IONIQ 5 nhận voucher sạc miễn phí 6 tháng.</p>", Image = "/images/news/ioniq5-event.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-22 08:00:00", LogLUDateTime = "2026-09-22 09:30:00", PublishDateTime = "2026-09-22 10:00:00" },
            new() { Title = "Hyundai Tucson 2026 nâng cấp gói an toàn chủ động SmartSense", Description = "Bổ sung camera 360 độ sắc nét và hỗ trợ giữ làn đường thế hệ mới.", TypeId = 1, Type = "Tin sản phẩm", DealerCode = "HTC", DealerName = "Hyundai Thành Công Việt Nam", Content = "<p>Hyundai Tucson tiếp tục dẫn đầu phân khúc C-SUV tại Việt Nam.</p>", Image = "/images/news/tucson-2026.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-24 08:00:00", LogLUDateTime = "2026-09-24 10:00:00", PublishDateTime = "2026-09-24 11:00:00" },
            new() { Title = "Chính sách nâng hạng thẻ Bạch Kim dành cho chủ xe Palisade & Custin", Description = "Nhân đôi điểm tích lũy dịch vụ và miễn phí cứu hộ 24/7 toàn quốc.", TypeId = 3, Type = "Hội viên HyundaiMe", DealerCode = "HTC", DealerName = "Hyundai Thành Công Việt Nam", Content = "<p>Đặc quyền hội viên hạng Bạch Kim trên ứng dụng HyundaiMe.</p>", Image = "/images/news/platinum-club.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-26 08:00:00", LogLUDateTime = "2026-09-26 11:00:00", PublishDateTime = "2026-09-26 12:00:00" },
            new() { Title = "Khai trương xưởng dịch vụ ủy quyền Hyundai Cầu Giấy tiêu chuẩn 3S", Description = "Trang bị 24 khoang sửa chữa nhanh và phòng sơn gốc nước thân thiện môi trường.", TypeId = 2, Type = "Hệ thống đại lý", DealerCode = "HTC.HN02", DealerName = "Hyundai Cầu Giấy", Content = "<p>Hyundai Cầu Giấy chính thức đi vào hoạt động phục vụ khách hàng khu vực Tây Hà Nội.</p>", Image = "/images/news/dealer-hn02.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-28 08:00:00", LogLUDateTime = "2026-09-28 09:00:00", PublishDateTime = "2026-09-28 10:00:00" },
            new() { Title = "Hướng dẫn sử dụng tính năng nhắc lịch bảo dưỡng thông minh trên HyundaiMe", Description = "Nhận thông báo tự động theo số KM và thời gian thực từ hệ thống DMS.", TypeId = 3, Type = "Hướng dẫn", DealerCode = "HTC", DealerName = "Hyundai Thành Công Việt Nam", Content = "<p>Đồng bộ lịch sử sửa chữa trực tiếp giữa đại lý và ứng dụng di động.</p>", Image = "/images/news/app-guide.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-10-01 08:00:00", LogLUDateTime = "2026-10-01 09:00:00", PublishDateTime = "2026-10-01 09:30:00" },
            new() { Title = "Ưu đãi lệ phí trước bạ tháng 10 cho Accent, Creta và Stargazer X", Description = "Hỗ trợ lên đến 50% lệ phí trước bạ và tặng gói bảo hiểm vật chất 1 năm.", TypeId = 2, Type = "Khuyến mãi bán hàng", DealerCode = "HTC.DN01", DealerName = "Hyundai Sông Hàn", Content = "<p>Cơ hội sở hữu xe Hyundai với chi phí lăn bánh hấp dẫn nhất năm.</p>", Image = "/images/news/promo-oct.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-10-03 08:00:00", LogLUDateTime = "2026-10-03 10:00:00", PublishDateTime = "2026-10-03 10:30:00" }
        })
        {
            if (existingWebNews.Add(n.Title)) db.HtcWebNews.Add(n);
        }

        var existingTabNews = db.HtcTabletNews.Select(x => x.Title).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var tn in new HtcTabletNewsEntity[]
        {
            new() { Title = "Tài liệu bán hàng iPad — So sánh Tucson & đối thủ phân khúc C-SUV", Description = "Bảng thông số nổi bật dành cho tư vấn bán hàng showroom.", TypeId = 10, Type = "Tài liệu Tablet", DealerCode = "HTC", DealerName = "Hyundai Thành Công", Content = "<p>Điểm vượt trội của Hyundai Tucson 2026 về gói an toàn SmartSense.</p>", Image = "/images/tablet/tucson-deck.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-18 08:00:00", LogLUDateTime = "2026-09-18 08:30:00" },
            new() { Title = "Brochure tương tác Hyundai Santa Fe Hybrid 2026 cho Tablet", Description = "Phân tích hệ truyền động Hybrid 1.6L Turbo và trang bị nội thất 3 hàng ghế.", TypeId = 10, Type = "Tài liệu Tablet", DealerCode = "HTC", DealerName = "Hyundai Thành Công", Content = "<p>Tài liệu đào tạo sản phẩm cho TVBH tại showroom 3S.</p>", Image = "/images/tablet/santafe-deck.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-21 08:00:00", LogLUDateTime = "2026-09-21 09:00:00" },
            new() { Title = "Cẩm nang tư vấn xe điện Hyundai IONIQ 5 — Pin & Trạm sạc", Description = "Giải đáp 15 câu hỏi thường gặp về bảo hành pin 8 năm và sạc nhanh DC.", TypeId = 11, Type = "Đào tạo EV", DealerCode = "HTC.HCM01", DealerName = "Hyundai Đông Sài Gòn", Content = "<p>Quy trình bàn giao xe điện chuyên biệt cho khách hàng.</p>", Image = "/images/tablet/ioniq5-guide.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-25 08:00:00", LogLUDateTime = "2026-09-25 10:00:00" },
            new() { Title = "Quy trình đón tiếp khách đặt hẹn HyundaiMe tại quầy CVDV", Description = "Chuẩn hóa thời gian tiếp nhận dưới 5 phút và đồng bộ RO trên DMS.", TypeId = 12, Type = "Quy trình dịch vụ", DealerCode = "HTC.HN01", DealerName = "Hyundai Giải Phóng", Content = "<p>Nâng cao chỉ số hài lòng khách hàng J.D. Power CSI.</p>", Image = "/images/tablet/cs-sop.jpg", DeletionStatus = 0, FlagActive = 1, CreateDateTime = "2026-09-29 08:00:00", LogLUDateTime = "2026-09-29 09:15:00" }
        })
        {
            if (existingTabNews.Add(tn.Title)) db.HtcTabletNews.Add(tn);
        }

        var existingLocs = db.HtcWebLocationDiscounts.Select(x => x.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var l in new HtcWebLocationDiscountEntity[]
        {
            new() { Name = "Hà Nội", StampDuty = 12, RegistrationFee = 20000000m, Unit = "VNĐ", Order = 1, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
            new() { Name = "TP. Hồ Chí Minh", StampDuty = 10, RegistrationFee = 20000000m, Unit = "VNĐ", Order = 2, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
            new() { Name = "Hải Phòng", StampDuty = 12, RegistrationFee = 1000000m, Unit = "VNĐ", Order = 3, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
            new() { Name = "Đà Nẵng", StampDuty = 10, RegistrationFee = 1000000m, Unit = "VNĐ", Order = 4, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
            new() { Name = "Tỉnh / Thành phố khác", StampDuty = 10, RegistrationFee = 1000000m, Unit = "VNĐ", Order = 5, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" }
        })
        {
            if (existingLocs.Add(l.Name)) db.HtcWebLocationDiscounts.Add(l);
        }

        var existingFees = db.HtcWebPriceOptions.Select(x => x.FeeName).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var po in new HtcWebPriceOptionEntity[]
        {
            new() { FeeName = "Phí bảo trì đường bộ (1 năm)", FeeValue = 1560000m, Unit = "VNĐ", Order = 1, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
            new() { FeeName = "Bảo hiểm TNDS bắt buộc", FeeValue = 480700m, Unit = "VNĐ", Order = 2, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
            new() { FeeName = "Phí đăng kiểm lưu hành", FeeValue = 340000m, Unit = "VNĐ", Order = 3, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
            new() { FeeName = "Phí dịch vụ đăng ký & bấm biển", FeeValue = 1500000m, Unit = "VNĐ", Order = 4, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
            new() { FeeName = "Bảo hiểm vật chất thân vỏ (tham khảo)", FeeValue = 11500000m, Unit = "VNĐ", Order = 5, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" }
        })
        {
            if (existingFees.Add(po.FeeName)) db.HtcWebPriceOptions.Add(po);
        }

        // 9 dòng xe Hyundai trong Showroom
        var existingModels = db.HtcWebProducts.Select(x => x.ModelCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var modelSeeds = new HtcWebProductEntity[]
        {
            new() { CategoryId = 1, CategoryName = "SUV", Name = "Hyundai Tucson", ModelCode = "TUCSON", Slogan = "Khai mở giới hạn", ShortDescription = "SUV hạng C với công nghệ Hyundai SmartSense", Image = "/images/cars/tucson.png", Thumbnail = "/images/cars/tucson-thumb.png", Catalog = "/catalogs/tucson.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 },
            new() { CategoryId = 1, CategoryName = "SUV", Name = "Hyundai Santa Fe", ModelCode = "SANTAFE", FuelType = "HEV", BaseWarrantyYears = 5, BaseWarrantyKm = 100000, Slogan = "Sống trọn đam mê", ShortDescription = "SUV 7 chỗ cao cấp thế hệ mới", Image = "/images/cars/santafe.png", Thumbnail = "/images/cars/santafe-thumb.png", Catalog = "/catalogs/santafe.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 },
            new() { CategoryId = 1, CategoryName = "SUV", Name = "Hyundai Creta", ModelCode = "CRETA", FuelType = "ICE", Slogan = "Tâm điểm mọi ánh nhìn", ShortDescription = "B-SUV đô thị trẻ trung trang bị an toàn toàn diện", Image = "/images/cars/creta.png", Thumbnail = "/images/cars/creta-thumb.png", Catalog = "/catalogs/creta.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 },
            new() { CategoryId = 2, CategoryName = "Sedan", Name = "Hyundai Accent", ModelCode = "ACCENT", FuelType = "ICE", Slogan = "Khởi đầu chuẩn mực mới", ShortDescription = "Sedan hạng B bán chạy hàng đầu phân khúc", Image = "/images/cars/accent.png", Thumbnail = "/images/cars/accent-thumb.png", Catalog = "/catalogs/accent.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 },
            new() { CategoryId = 1, CategoryName = "SUV", Name = "Hyundai Palisade", ModelCode = "PALISADE", FuelType = "ICE", Slogan = "Định chuẩn thượng lưu", ShortDescription = "SUV cỡ lớn đầu bảng 6/7 chỗ ngồi đẳng cấp", Image = "/images/cars/palisade.png", Thumbnail = "/images/cars/palisade-thumb.png", Catalog = "/catalogs/palisade.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 },
            new() { CategoryId = 4, CategoryName = "Xe điện (EV)", Name = "Hyundai IONIQ 5", ModelCode = "IONIQ5", FuelType = "BEV", BaseWarrantyYears = 8, BaseWarrantyKm = 160000, Slogan = "Tương lai chuyển động", ShortDescription = "Xe thuần điện nền tảng E-GMP sạc siêu nhanh 800V", Image = "/images/cars/ioniq5.png", Thumbnail = "/images/cars/ioniq5-thumb.png", Catalog = "/catalogs/ioniq5.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 },
            new() { CategoryId = 3, CategoryName = "MPV", Name = "Hyundai Custin", ModelCode = "CUSTO", Slogan = "Tiện nghi xứng tầm doanh nhân", ShortDescription = "MPV cỡ trung cửa trượt điện, ghế thương gia hàng 2", Image = "/images/cars/custin.png", Thumbnail = "/images/cars/custin-thumb.png", Catalog = "/catalogs/custin.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 },
            new() { CategoryId = 3, CategoryName = "MPV", Name = "Hyundai Stargazer X", ModelCode = "STARGAZER", Slogan = "Bùng nổ chất riêng", ShortDescription = "MPV lai SUV 7 chỗ thực dụng cho gia đình Việt", Image = "/images/cars/stargazer.png", Thumbnail = "/images/cars/stargazer-thumb.png", Catalog = "/catalogs/stargazer.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 },
            new() { CategoryId = 2, CategoryName = "Sedan", Name = "Hyundai Elantra", ModelCode = "ELANTRA", Slogan = "Bản lĩnh tiên phong", ShortDescription = "Sedan hạng C thiết kế thể thao Sensuous Sportiness", Image = "/images/cars/elantra.png", Thumbnail = "/images/cars/elantra-thumb.png", Catalog = "/catalogs/elantra.pdf", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1 }
        };
        var addedProducts = false;
        foreach (var p in modelSeeds)
        {
            if (existingModels.Add(p.ModelCode))
            {
                db.HtcWebProducts.Add(p);
                addedProducts = true;
            }
        }
        if (addedProducts) db.SaveChanges();

        var carByCode = db.HtcWebProducts.AsNoTracking()
            .GroupBy(x => x.ModelCode ?? "")
            .ToDictionary(g => g.Key, g => g.First().Id, StringComparer.OrdinalIgnoreCase);

        // Versions
        var existingVers = db.HtcWebVersions.Select(x => x.VersionName).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var verSeeds = new (string ModelCode, HtcWebVersionEntity Ver)[]
        {
            ("TUCSON", new HtcWebVersionEntity { VersionName = "Tucson 2.0 Xăng Đặc biệt", Price = 859000000m, Unit = "VNĐ", Capacity = 2.0, Gear = "6AT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("TUCSON", new HtcWebVersionEntity { VersionName = "Tucson 1.6 Turbo HTRAC", Price = 979000000m, Unit = "VNĐ", Capacity = 1.6, Gear = "7DCT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("SANTAFE", new HtcWebVersionEntity { VersionName = "Santa Fe Calligraphy Turbo", Price = 1365000000m, Unit = "VNĐ", Capacity = 2.5, Gear = "8DCT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("SANTAFE", new HtcWebVersionEntity { VersionName = "Santa Fe Hybrid Prestige", Price = 1269000000m, Unit = "VNĐ", Capacity = 1.6, Gear = "6AT Hybrid", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("CRETA", new HtcWebVersionEntity { VersionName = "Creta 1.5 Đặc biệt", Price = 650000000m, Unit = "VNĐ", Capacity = 1.5, Gear = "iVT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("CRETA", new HtcWebVersionEntity { VersionName = "Creta 1.5 Cao cấp", Price = 699000000m, Unit = "VNĐ", Capacity = 1.5, Gear = "iVT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("ACCENT", new HtcWebVersionEntity { VersionName = "Accent 1.5 AT Đặc biệt", Price = 529000000m, Unit = "VNĐ", Capacity = 1.5, Gear = "iVT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("PALISADE", new HtcWebVersionEntity { VersionName = "Palisade Prestige 7 chỗ", Price = 1589000000m, Unit = "VNĐ", Capacity = 2.2, Gear = "8AT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("IONIQ5", new HtcWebVersionEntity { VersionName = "IONIQ 5 Prestige 72.6 kWh", Price = 1450000000m, Unit = "VNĐ", Capacity = 0.0, Gear = "EV 1 cấp", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("CUSTO", new HtcWebVersionEntity { VersionName = "Custin 2.0T Cao cấp", Price = 999000000m, Unit = "VNĐ", Capacity = 2.0, Gear = "8AT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("STARGAZER", new HtcWebVersionEntity { VersionName = "Stargazer X Cao cấp", Price = 599000000m, Unit = "VNĐ", Capacity = 1.5, Gear = "iVT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }),
            ("ELANTRA", new HtcWebVersionEntity { VersionName = "Elantra N-Line 1.6 Turbo", Price = 769000000m, Unit = "VNĐ", Capacity = 1.6, Gear = "7DCT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" })
        };
        var addedVers = false;
        foreach (var (code, ver) in verSeeds)
        {
            if (carByCode.TryGetValue(code, out var carId) && existingVers.Add(ver.VersionName))
            {
                ver.CarId = carId;
                db.HtcWebVersions.Add(ver);
                addedVers = true;
            }
        }
        if (addedVers) db.SaveChanges();

        var verByName = db.HtcWebVersions.AsNoTracking()
            .GroupBy(x => x.VersionName ?? "")
            .ToDictionary(g => g.Key, g => g.First().Id, StringComparer.OrdinalIgnoreCase);

        // Properties
        var existingProps = db.HtcWebProperties.Select(x => x.Title).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, title, desc) in new[]
        {
            ("TUCSON", "Ngoại thất Parametric Dynamics", "Đèn định vị LED ẩn lưới tản nhiệt đặc trưng"),
            ("SANTAFE", "Khoang lái toàn cảnh kép 12.3 inch", "Màn hình cong Panoramic tích hợp cần số điện tử sau vô lăng"),
            ("CRETA", "Gói an toàn chủ động Hyundai SmartSense", "Hỗ trợ phòng tránh va chạm phía trước FCA & cảnh báo điểm mù BCA"),
            ("PALISADE", "Không gian thương gia 7 chỗ sang trọng", "Ghế da Nappa sưởi & làm mát cả 2 hàng ghế đầu"),
            ("IONIQ5", "Công nghệ sạc nhanh 800V & V2L", "Sạc 10-80% chỉ trong 18 phút, cấp nguồn điện 220V ngoài trời")
        })
        {
            if (carByCode.TryGetValue(code, out var carId) && existingProps.Add(title))
            {
                db.HtcWebProperties.Add(new HtcWebPropertyEntity
                {
                    CarId = carId, Title = title,
                    HtmlForPC = $"<div>{desc}</div>",
                    HtmlForMobileWeb = $"<div>{desc}</div>",
                    HtmlForMobileApp = desc,
                    Order = 1, FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00"
                });
            }
        }

        // Specs & SpecDetails
        var existingSpecs = db.HtcWebSpecs.Select(x => x.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var addedSpecs = false;
        foreach (var s in new HtcWebSpecEntity[]
        {
            new() { Name = "Động cơ & Vận hành", SpecType = "ENGINE", Order = 1, FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" },
            new() { Name = "Kích thước & Trọng lượng", SpecType = "DIMENSION", Order = 2, FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" },
            new() { Name = "An toàn Hyundai SmartSense", SpecType = "SAFETY", Order = 3, FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" }
        })
        {
            if (existingSpecs.Add(s.Name))
            {
                db.HtcWebSpecs.Add(s);
                addedSpecs = true;
            }
        }
        if (addedSpecs) db.SaveChanges();

        var specByType = db.HtcWebSpecs.AsNoTracking()
            .GroupBy(x => x.SpecType ?? "")
            .ToDictionary(g => g.Key, g => g.First().Id, StringComparer.OrdinalIgnoreCase);

        var existingSpecDtls = db.HtcWebSpecDetails.Select(x => x.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (id, specType, verName, name, val, order) in new[]
        {
            ("SD-001", "ENGINE", "Tucson 2.0 Xăng Đặc biệt", "Công suất cực đại", "156 mã lực @ 6.200 vòng/phút", 1),
            ("SD-002", "ENGINE", "Tucson 1.6 Turbo HTRAC", "Công suất cực đại", "180 mã lực @ 5.500 vòng/phút", 2),
            ("SD-003", "ENGINE", "Santa Fe Calligraphy Turbo", "Công suất cực đại", "281 mã lực @ 5.800 vòng/phút", 3),
            ("SD-004", "DIMENSION", "Santa Fe Calligraphy Turbo", "Chiều dài cơ sở", "2.815 mm", 4),
            ("SD-005", "SAFETY", "Creta 1.5 Cao cấp", "Số túi khí", "6 túi khí + SmartSense", 5),
            ("SD-006", "ENGINE", "Accent 1.5 AT Đặc biệt", "Động cơ Smartstream", "1.5L MPI — 115 mã lực", 6),
            ("SD-007", "ENGINE", "Palisade Prestige 7 chỗ", "Động cơ Diesel", "2.2L CRDi — 200 mã lực / 440 Nm", 7),
            ("SD-008", "ENGINE", "IONIQ 5 Prestige 72.6 kWh", "Quãng đường 1 lần sạc", "451 km (chuẩn WLTP)", 8),
            ("SD-009", "DIMENSION", "Custin 2.0T Cao cấp", "Kích thước D x R x C", "4.950 x 1.850 x 1.734 mm", 9),
            ("SD-010", "SAFETY", "Elantra N-Line 1.6 Turbo", "Hệ thống phanh", "Đĩa 4 bánh ABS/EBD/BA/ESC/HAC", 10)
        })
        {
            if (existingSpecDtls.Add(id)
                && specByType.TryGetValue(specType, out var specId)
                && verByName.TryGetValue(verName, out var verId))
            {
                db.HtcWebSpecDetails.Add(new HtcWebSpecDetailEntity
                {
                    Id = id, SpecId = specId, VersionId = verId,
                    Name = name, Value = val, Order = order,
                    FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00"
                });
            }
        }

        // Colors & 360
        var existingColors = db.HtcWebColors.Select(x => x.Image).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, colorIdx, colorName, img, json360) in new[]
        {
            ("TUCSON", 1, "Trắng ngọc trai", "/images/cars/tucson-white.png", "[\"/images/360/tucson-white-01.png\",\"/images/360/tucson-white-02.png\",\"/images/360/tucson-white-03.png\"]"),
            ("TUCSON", 2, "Xanh lục bảo", "/images/cars/tucson-emerald.png", "[\"/images/360/tucson-emerald-01.png\",\"/images/360/tucson-emerald-02.png\"]"),
            ("SANTAFE", 2, "Đen huyền bí", "/images/cars/santafe-black.png", "[\"/images/360/santafe-black-01.png\",\"/images/360/santafe-black-02.png\"]"),
            ("SANTAFE", 3, "Nâu đất nung Terracotta", "/images/cars/santafe-terracotta.png", "[\"/images/360/santafe-terra-01.png\",\"/images/360/santafe-terra-02.png\"]"),
            ("CRETA", 1, "Đỏ rực rỡ", "/images/cars/creta-red.png", "[\"/images/360/creta-red-01.png\",\"/images/360/creta-red-02.png\"]"),
            ("ACCENT", 1, "Bạc ánh kim", "/images/cars/accent-silver.png", "[\"/images/360/accent-silver-01.png\",\"/images/360/accent-silver-02.png\"]"),
            ("PALISADE", 1, "Xanh bóng đêm Moonlight", "/images/cars/palisade-navy.png", "[\"/images/360/palisade-navy-01.png\",\"/images/360/palisade-navy-02.png\"]"),
            ("IONIQ5", 1, "Vàng trọng lực mờ Gravity Gold", "/images/cars/ioniq5-gold.png", "[\"/images/360/ioniq5-gold-01.png\",\"/images/360/ioniq5-gold-02.png\"]"),
            ("CUSTO", 1, "Xanh đại dương", "/images/cars/custin-blue.png", "[\"/images/360/custin-blue-01.png\",\"/images/360/custin-blue-02.png\"]"),
            ("ELANTRA", 1, "Xám kim loại Cyber Grey", "/images/cars/elantra-grey.png", "[\"/images/360/elantra-grey-01.png\",\"/images/360/elantra-grey-02.png\"]")
        })
        {
            if (carByCode.TryGetValue(code, out var carId) && existingColors.Add(img))
            {
                db.HtcWebColors.Add(new HtcWebColorEntity
                {
                    CarId = carId, Color = colorIdx, ColorName = colorName,
                    Image = img, Image360ListJson = json360,
                    FlagActive = 1, CreateDateTime = "2026-09-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00"
                });
            }
        }
    }

    /// <summary>Nạp dữ liệu mẫu thật cho hồ sơ Bảo hành/Bảo hiểm (Ser_WarrantyClaim) và Đánh giá CSAT (Ser_CsatReview).</summary>
    private static void SeedWarrantyAndCsat(AppDbContext db)
    {
        var existingClaims = db.SerWarrantyClaims.Select(x => x.ClaimNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var claims = new SerWarrantyClaimEntity[]
        {
            new()
            {
                ClaimNo = "BH-2026-0001", ROID = "1003", RONo = "RO-HCM01-260925", ClaimType = "INSURANCE",
                CustomerName = "Lê Thị Bích Ngọc", CustomerMobile = "0988776655", PlateNo = "51K-678.90",
                VIN = "RLUA241BBN0001002", ModelCode = "SANTAFE", DealerCode = "HTC.HCM01",
                IssueDescription = "Sửa chữa cản trước và đèn pha trái theo bảo hiểm vật chất PVI",
                ClaimAmount = 4950000, ApprovedAmount = 4500000, Status = "APPROVED",
                CreateDateTime = "2026-09-25 10:30:00", LogLUDateTime = "2026-09-25 16:15:00"
            },
            new()
            {
                ClaimNo = "BH-2026-0002", ROID = "1009", RONo = "RO-HN01-261001", ClaimType = "INSURANCE",
                CustomerName = "Ngô Thị Mai Phương", CustomerMobile = "0979445566", PlateNo = "30K-412.79",
                VIN = "RLUA241BBN0001008", ModelCode = "STARGAZER", DealerCode = "HTC.HN01",
                IssueDescription = "Sơn dặm cản trước & xử lý vết xước thân vỏ theo bảo hiểm Bảo Việt",
                ClaimAmount = 3300000, ApprovedAmount = 3000000, Status = "PENDING",
                CreateDateTime = "2026-10-01 10:00:00", LogLUDateTime = "2026-10-01 15:10:00"
            },
            new()
            {
                ClaimNo = "BH-2026-0003", ROID = "1013", RONo = "RO-HN01-261005", ClaimType = "INSURANCE",
                CustomerName = "Hoàng Anh Tuấn", CustomerMobile = "0945667799", PlateNo = "30F-992.11",
                VIN = "RLUA241BBN0001012", ModelCode = "SANTAFE", DealerCode = "HTC.HN01",
                IssueDescription = "Thay cụm gương chiếu hậu điện tích hợp camera 360°",
                ClaimAmount = 7700000, ApprovedAmount = 7000000, Status = "PENDING",
                CreateDateTime = "2026-10-05 09:20:00", LogLUDateTime = "2026-10-05 11:25:00"
            },
            new()
            {
                ClaimNo = "BH-2026-0004", ROID = "1007", RONo = "RO-HCM01-260929", ClaimType = "WARRANTY",
                CustomerName = "Trương Tấn Phát", CustomerMobile = "0938667788", PlateNo = "51L-334.55",
                VIN = "RLUA241BBN0001006", ModelCode = "IONIQ5", DealerCode = "HTC.HCM01",
                IssueDescription = "Bảo hành chính hãng bộ điều khiển sạc tích hợp ICCU & cập nhật phần mềm",
                ClaimAmount = 2145000, ApprovedAmount = 2145000, Status = "SETTLED",
                CreateDateTime = "2026-09-29 11:00:00", LogLUDateTime = "2026-09-29 16:00:00"
            },
            new()
            {
                ClaimNo = "BH-2026-0005", ROID = "1011", RONo = "RO-HN02-261003", ClaimType = "WARRANTY",
                CustomerName = "Đặng Quốc Việt", CustomerMobile = "0983556677", PlateNo = "30L-118.68",
                VIN = "RLUA241BBN0001010", ModelCode = "TUCSON", DealerCode = "HTC.HN02",
                IssueDescription = "Kiểm tra & thay thế cảm biến áp suất lốp TPMS theo chính sách bảo hành 5 năm",
                ClaimAmount = 2640000, ApprovedAmount = 0, Status = "PENDING",
                CreateDateTime = "2026-10-03 09:15:00", LogLUDateTime = "2026-10-03 09:30:00"
            }
        };
        foreach (var c in claims)
        {
            if (existingClaims.Add(c.ClaimNo)) db.SerWarrantyClaims.Add(c);
        }

        var existingReviews = db.SerCsatReviews.Select(x => x.ReviewNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var reviews = new SerCsatReviewEntity[]
        {
            new()
            {
                ReviewNo = "CSAT-2026-0001", ROID = "1002", RONo = "RO-HN01-260920",
                CustomerName = "Nguyễn Văn An", CustomerMobile = "0912345678", PlateNo = "30G-123.45",
                ModelName = "Hyundai Tucson 2.0 Đặc biệt", DealerCode = "HTC.HN01", AdvisorName = "Trần Minh Tuấn",
                Rating = 5.0, ServiceSpeed = "Đúng hẹn", AdvisorScore = "Tận tâm · Chuyên nghiệp",
                FeedbackNote = "Xưởng tiếp nhận nhanh, xe rửa sạch sẽ trước khi bàn giao.",
                CreateDateTime = "2026-09-20 15:10:00", LogLUDateTime = "2026-09-20 15:10:00"
            },
            new()
            {
                ReviewNo = "CSAT-2026-0002", ROID = "1005", RONo = "RO-HN02-260927",
                CustomerName = "Phạm Quang Minh", CustomerMobile = "0913456789", PlateNo = "30K-246.80",
                ModelName = "Hyundai Accent 1.5 AT Đặc biệt", DealerCode = "HTC.HN02", AdvisorName = "Nguyễn Hoàng Nam",
                Rating = 4.8, ServiceSpeed = "Nhanh chóng", AdvisorScore = "Tận tâm · Chuyên nghiệp",
                FeedbackNote = "Tư vấn rõ ràng chi phí bảo dưỡng 20.000 km, phòng chờ tiện nghi.",
                CreateDateTime = "2026-09-27 12:30:00", LogLUDateTime = "2026-09-27 12:30:00"
            },
            new()
            {
                ReviewNo = "CSAT-2026-0003", ROID = "1006", RONo = "RO-DN01-260928",
                CustomerName = "Võ Thị Thanh Hà", CustomerMobile = "0905223344", PlateNo = "43A-789.12",
                ModelName = "Hyundai Palisade Exclusive 7 chỗ", DealerCode = "HTC.DN01", AdvisorName = "Phạm Quốc Huy",
                Rating = 5.0, ServiceSpeed = "Đúng hẹn", AdvisorScore = "Chu đáo · Nhiệt tình",
                FeedbackNote = "Thay má phanh trước êm ái, cố vấn giải thích kỹ các hạng mục kiểm tra.",
                CreateDateTime = "2026-09-28 16:00:00", LogLUDateTime = "2026-09-28 16:00:00"
            },
            new()
            {
                ReviewNo = "CSAT-2026-0004", ROID = "1008", RONo = "RO-HP01-260930",
                CustomerName = "Bùi Đức Thắng", CustomerMobile = "0912889900", PlateNo = "15A-901.23",
                ModelName = "Hyundai Custin 2.0T Cao cấp", DealerCode = "HTC.HP01", AdvisorName = "Trần Minh Tuấn",
                Rating = 4.5, ServiceSpeed = "Đúng hẹn", AdvisorScore = "Chuyên nghiệp",
                FeedbackNote = "Chất lượng kỹ thuật tốt, thời gian chờ thanh toán hơi lâu vào cuối buổi.",
                CreateDateTime = "2026-09-30 14:45:00", LogLUDateTime = "2026-09-30 14:45:00"
            },
            new()
            {
                ReviewNo = "CSAT-2026-0005", ROID = "1010", RONo = "RO-HCM01-261002",
                CustomerName = "Huỳnh Văn Kiên", CustomerMobile = "0909114477", PlateNo = "51H-808.09",
                ModelName = "Hyundai Elantra N-Line", DealerCode = "HTC.HCM01", AdvisorName = "Phạm Quốc Huy",
                Rating = 5.0, ServiceSpeed = "Nhanh chóng", AdvisorScore = "Tận tâm · Chuyên nghiệp",
                FeedbackNote = "Cân chỉnh thước lái 3D chuẩn xác, xe chạy đầm chắc hơn hẳn.",
                CreateDateTime = "2026-10-02 14:00:00", LogLUDateTime = "2026-10-02 14:00:00"
            },
            new()
            {
                ReviewNo = "CSAT-2026-0006", ROID = "1012", RONo = "RO-DN01-261004",
                CustomerName = "Lương Thị Thu Thảo", CustomerMobile = "0914778899", PlateNo = "43A-567.89",
                ModelName = "Hyundai Creta Đặc biệt", DealerCode = "HTC.DN01", AdvisorName = "Phạm Quốc Huy",
                Rating = 4.9, ServiceSpeed = "Đúng hẹn", AdvisorScore = "Chu đáo · Thân thiện",
                FeedbackNote = "Hài lòng với dịch vụ bảo dưỡng định kỳ và ưu đãi hội viên Hyundai Me.",
                CreateDateTime = "2026-10-04 17:15:00", LogLUDateTime = "2026-10-04 17:15:00"
            }
        };
        foreach (var r in reviews)
        {
            if (existingReviews.Add(r.ReviewNo)) db.SerCsatReviews.Add(r);
        }
    }

    /// <summary>Nạp Master Đại lý, CVDV, Garage Đa xe (VIN), Chiến dịch Triệu hồi &amp; Push Campaign Analytics.</summary>
    private static void SeedEnterpriseMastersAndGarage(AppDbContext db)
    {
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var existingDealers = db.MstDealers.Select(x => x.DealerCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var dealers = new MstDealerEntity[]
        {
            new() { DealerCode = "HTC.HN01", DealerName = "Hyundai Giải Phóng (Hà Nội)", DealerType = "3S", ProvinceName = "Hà Nội", Address = "Km 8 Giải Phóng, Hoàng Mai, Hà Nội", Phone = "024-3681-3968", DirectorName = "Nguyễn Hoàng Việt", ServiceBaysCount = 16, SlotsPerHour = 5, FlagActive = "1", CreatedAt = now },
            new() { DealerCode = "HTC.HN02", DealerName = "Hyundai Cầu Giấy (Hà Nội)", DealerType = "3S", ProvinceName = "Hà Nội", Address = "99 Phạm Văn Đồng, Cầu Giấy, Hà Nội", Phone = "024-3768-9999", DirectorName = "Trần Mạnh Hùng", ServiceBaysCount = 14, SlotsPerHour = 4, FlagActive = "1", CreatedAt = now },
            new() { DealerCode = "HTC.HCM01", DealerName = "Hyundai Thành Công Đông Sài Gòn (TP.HCM)", DealerType = "3S", ProvinceName = "TP. Hồ Chí Minh", Address = "409 Võ Nguyên Giáp, Thủ Đức, TP.HCM", Phone = "028-3740-6666", DirectorName = "Lê Quang Vinh", ServiceBaysCount = 20, SlotsPerHour = 6, FlagActive = "1", CreatedAt = now },
            new() { DealerCode = "HTC.DN01", DealerName = "Hyundai Sông Hàn (Đà Nẵng)", DealerType = "3S", ProvinceName = "Đà Nẵng", Address = "86 Duy Tân, Hải Châu, Đà Nẵng", Phone = "0236-378-3888", DirectorName = "Đặng Ngọc Minh", ServiceBaysCount = 12, SlotsPerHour = 4, FlagActive = "1", CreatedAt = now },
            new() { DealerCode = "HTC.HP01", DealerName = "Hyundai Hải Phòng", DealerType = "3S", ProvinceName = "Hải Phòng", Address = "742 Nguyễn Văn Linh, Lê Chân, Hải Phòng", Phone = "0225-374-2666", DirectorName = "Phạm Tuấn Anh", ServiceBaysCount = 10, SlotsPerHour = 3, FlagActive = "1", CreatedAt = now }
        };
        foreach (var d in dealers)
            if (existingDealers.Add(d.DealerCode)) db.MstDealers.Add(d);

        var existingAdvisors = db.MstServiceAdvisors.Select(x => x.AdvisorCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var advisors = new MstServiceAdvisorEntity[]
        {
            new() { AdvisorCode = "CVDV01", FullName = "Trần Minh Tuấn", DealerCode = "HTC.HN01", RoleType = "CVDV", Specialty = "Bảo dưỡng nhanh & Động cơ", Phone = "0981112201", CertificationLevel = "Hyundai Master", MaxDailyAppointments = 14, FlagActive = "1" },
            new() { AdvisorCode = "CVDV02", FullName = "Phạm Quốc Huy", DealerCode = "HTC.HCM01", RoleType = "CVDV", Specialty = "Đồng sơn & Bảo hiểm", Phone = "0981112202", CertificationLevel = "Hyundai Expert", MaxDailyAppointments = 12, FlagActive = "1" },
            new() { AdvisorCode = "CVDV03", FullName = "Nguyễn Hoàng Nam", DealerCode = "HTC.HN02", RoleType = "CVDV", Specialty = "Điện - Hybrid & Chẩn đoán", Phone = "0981112203", CertificationLevel = "EV Specialist", MaxDailyAppointments = 12, FlagActive = "1" },
            new() { AdvisorCode = "CVDV04", FullName = "Vũ Đình Khang", DealerCode = "HTC.DN01", RoleType = "KTV_TRUONG", Specialty = "Kiểm định QC & Chẩn đoán G-Scan", Phone = "0981112204", CertificationLevel = "Hyundai Master", MaxDailyAppointments = 10, FlagActive = "1" }
        };
        foreach (var a in advisors)
            if (existingAdvisors.Add(a.AdvisorCode)) db.MstServiceAdvisors.Add(a);

        var existingRecalls = db.MstRecallCampaigns.Select(x => x.CampaignCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var recalls = new MstRecallCampaignEntity[]
        {
            new() { CampaignCode = "RC-2026-SF01", Title = "Cập nhật phần mềm ECU phanh tái sinh & ICCU Santa Fe", ModelCode = "SANTAFE", FixDescription = "Cập nhật firmware ICCU & kiểm tra cầu chì cao áp miễn phí tại đại lý 3S.", StartDate = "2026-08-01", FlagActive = "1" },
            new() { CampaignCode = "RC-2026-EV01", Title = "Kiểm tra hệ thống làm mát pin cao áp IONIQ 5", ModelCode = "IONIQ5", FixDescription = "Kiểm tra van dẫn chất làm mát pin chuẩn toàn cầu.", StartDate = "2026-09-01", FlagActive = "1" }
        };
        foreach (var rc in recalls)
            if (existingRecalls.Add(rc.CampaignCode)) db.MstRecallCampaigns.Add(rc);

        var existingGarage = db.CustomerVehicles.Select(x => x.VIN).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var garage = new CustomerVehicleEntity[]
        {
            new() { CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerMobile = "0912345678", PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt", YearModel = 2024, ColorName = "Trắng Ngà", OdometerKm = 18500, NextMaintenanceDate = DateTime.Today.AddMonths(3).ToString("yyyy-MM-dd"), NextMaintenanceKm = 20000, RecallFlag = false, DealerCode = "HTC.HN01", IsPrimary = true, CreatedAt = now, LogLUDateTime = now },
            new() { CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerMobile = "0912345678", PlateNo = "30K-888.66", VIN = "KMHKR81AFNU008866", TradeMarkCode = "HYUNDAI", ModelCode = "IONIQ5", ModelName = "Hyundai IONIQ 5 Exclusive (BEV)", YearModel = 2025, ColorName = "Xám Titan", OdometerKm = 6400, NextMaintenanceDate = DateTime.Today.AddDays(45).ToString("yyyy-MM-dd"), NextMaintenanceKm = 10000, RecallFlag = true, RecallNote = "RC-2026-EV01: Kiểm tra làm mát pin miễn phí", DealerCode = "HTC.HN01", IsPrimary = false, CreatedAt = now, LogLUDateTime = now },
            new() { CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc", CustomerMobile = "0988776655", PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid", YearModel = 2025, ColorName = "Đen Ngọc Trai", OdometerKm = 14200, NextMaintenanceDate = DateTime.Today.AddDays(12).ToString("yyyy-MM-dd"), NextMaintenanceKm = 15000, RecallFlag = true, RecallNote = "RC-2026-SF01: Cập nhật ECU ICCU", DealerCode = "HTC.HCM01", IsPrimary = true, CreatedAt = now, LogLUDateTime = now },
            new() { CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", CustomerMobile = "0903112233", PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003", TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp", YearModel = 2024, ColorName = "Đỏ Đô", OdometerKm = 22000, NextMaintenanceDate = DateTime.Today.AddMonths(2).ToString("yyyy-MM-dd"), NextMaintenanceKm = 25000, RecallFlag = false, DealerCode = "HTC.HN01", IsPrimary = true, CreatedAt = now, LogLUDateTime = now },
            new() { CustomerCode = "CUS1004", CustomerName = "Phạm Quang Minh", CustomerMobile = "0913456789", PlateNo = "30K-246.80", VIN = "RLUA241BBN0001004", TradeMarkCode = "HYUNDAI", ModelCode = "ACCENT", ModelName = "Hyundai Accent 1.5 AT Đặc biệt", YearModel = 2024, ColorName = "Bạc Ánh Kim", OdometerKm = 19800, NextMaintenanceDate = DateTime.Today.AddDays(7).ToString("yyyy-MM-dd"), NextMaintenanceKm = 20000, RecallFlag = false, DealerCode = "HTC.HN02", IsPrimary = true, CreatedAt = now, LogLUDateTime = now },
            new() { CustomerCode = "CUS1005", CustomerName = "Võ Thị Thanh Hà", CustomerMobile = "0905223344", PlateNo = "43A-789.12", VIN = "RLUA241BBN0001005", TradeMarkCode = "HYUNDAI", ModelCode = "PALISADE", ModelName = "Hyundai Palisade Exclusive", YearModel = 2025, ColorName = "Xanh Lục Bảo", OdometerKm = 9500, NextMaintenanceDate = DateTime.Today.AddMonths(4).ToString("yyyy-MM-dd"), NextMaintenanceKm = 10000, RecallFlag = false, DealerCode = "HTC.DN01", IsPrimary = true, CreatedAt = now, LogLUDateTime = now }
        };
        foreach (var v in garage)
            if (existingGarage.Add(v.VIN)) db.CustomerVehicles.Add(v);

        var existingPush = db.PushCampaigns.Select(x => x.CampaignCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var campaigns = new PushCampaignEntity[]
        {
            new() { CampaignCode = "CMP-2026-MAINT", Title = "Nhắc bảo dưỡng định kỳ tháng & Tặng voucher 300k", Channel = "PUSH", TargetSegment = "DUE_MAINTENANCE", BodyPreview = "Xe của Quý khách sắp đến mốc bảo dưỡng. Đặt hẹn ngay trên Hyundai Me để được ưu tiên khoang EM!", SentCount = 1240, DeliveredCount = 1198, OpenedCount = 742, BookedCount = 186, ConversionRatePct = 15.0, Status = "SENT", SentAt = DateTime.Today.AddDays(-12).ToString("yyyy-MM-dd HH:mm"), CreatedAt = now },
            new() { CampaignCode = "CMP-2026-PLAT", Title = "Đặc quyền Hội viên Bạch Kim — Rửa xe & Kiểm tra 24 điểm", Channel = "ZALO_ZNS", TargetSegment = "PLATINUM", BodyPreview = "Tri ân hội viên Platinum: Miễn phí gói chăm sóc khoang máy & cân chỉnh độ chụm.", SentCount = 420, DeliveredCount = 415, OpenedCount = 310, BookedCount = 104, ConversionRatePct = 24.8, Status = "SENT", SentAt = DateTime.Today.AddDays(-6).ToString("yyyy-MM-dd HH:mm"), CreatedAt = now },
            new() { CampaignCode = "CMP-2026-RECALL", Title = "Thông báo Chiến dịch Kiểm tra ICCU & Pin cao áp miễn phí", Channel = "ZALO_ZNS", TargetSegment = "RECALL", BodyPreview = "Kính mời Quý khách đặt lịch kiểm tra kỹ thuật miễn phí 45 phút tại các Đại lý Hyundai 3S.", SentCount = 180, DeliveredCount = 178, OpenedCount = 152, BookedCount = 96, ConversionRatePct = 53.3, Status = "SENT", SentAt = DateTime.Today.AddDays(-3).ToString("yyyy-MM-dd HH:mm"), CreatedAt = now },
            new() { CampaignCode = "CMP-2026-WINTER", Title = "Ưu đãi 20% Ắc quy & Gạt mưa chính hãng cuối năm", Channel = "PUSH", TargetSegment = "ALL", BodyPreview = "Giảm trực tiếp 20% và tích gấp đôi điểm Loyalty khi thay phụ tùng chính hãng.", SentCount = 0, DeliveredCount = 0, OpenedCount = 0, BookedCount = 0, ConversionRatePct = 0, Status = "DRAFT", CreatedAt = now }
        };
        foreach (var cmp in campaigns)
            if (existingPush.Add(cmp.CampaignCode)) db.PushCampaigns.Add(cmp);
    }

    private static void SeedWave23AndMobilePlatform(AppDbContext db)
    {
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var ioniq = db.HtcWebProducts.FirstOrDefault(p => p.ModelCode == "IONIQ5");
        if (ioniq != null && string.IsNullOrWhiteSpace(ioniq.FuelType) || (ioniq != null && ioniq.FuelType != "BEV"))
        {
            ioniq.FuelType = "BEV";
            ioniq.BaseWarrantyYears = 8;
            ioniq.BaseWarrantyKm = 160000;
        }
        var sf = db.HtcWebProducts.FirstOrDefault(p => p.ModelCode == "SANTAFE");
        if (sf != null && sf.FuelType != "HEV") sf.FuelType = "HEV";

        var existingParams = db.MstParams.Select(x => x.ParamCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var pr in new MstParamEntity[]
        {
            new() { ParamCode = "UNITPOINTTOMONEY", ParamGroup = "LOYALTY", ParamValue = "1000", DataType = "NUMBER", Description = "Số tiền quy đổi cho 1 điểm thưởng (VNĐ/điểm)", FlagActive = "1" },
            new() { ParamCode = "MIN_REDEEM_POINTS", ParamGroup = "LOYALTY", ParamValue = "50", DataType = "NUMBER", Description = "Số điểm tối thiểu mỗi lần tiêu điểm", FlagActive = "1" },
            new() { ParamCode = "BOOKING_SLA_MINUTES", ParamGroup = "WORKSHOP", ParamValue = "30", DataType = "NUMBER", Description = "Thời hạn SLA xác nhận lịch hẹn (phút)", FlagActive = "1" },
            new() { ParamCode = "CSAT_VOC_THRESHOLD", ParamGroup = "CSKH", ParamValue = "3.0", DataType = "NUMBER", Description = "Ngưỡng sao tự động sinh Ticket VOC khiếu nại", FlagActive = "1" },
            new() { ParamCode = "EV_STAMP_EXEMPT_UNTIL", ParamGroup = "TAX_2026", ParamValue = "2027-02-28", DataType = "DATE", Description = "Hạn miễn 100% LPTB xe điện BEV theo NĐ 51/2025/NĐ-CP", FlagActive = "1" }
        })
        {
            if (existingParams.Add(pr.ParamCode)) db.MstParams.Add(pr);
        }

        var existingProv = db.MstProvinces.Select(x => x.ProvinceCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var pv in new MstProvinceEntity[]
        {
            new() { ProvinceCode = "01", ProvinceName = "Hà Nội", RegionCode = "NORTH", StampDutyRate = 12, RegistrationFee = 20000000m, LegacyProvinceCode = "HN-01", FlagActive = "1" },
            new() { ProvinceCode = "79", ProvinceName = "TP. Hồ Chí Minh", RegionCode = "SOUTH", StampDutyRate = 10, RegistrationFee = 20000000m, LegacyProvinceCode = "HCM-79", FlagActive = "1" },
            new() { ProvinceCode = "31", ProvinceName = "Hải Phòng", RegionCode = "NORTH", StampDutyRate = 12, RegistrationFee = 1000000m, LegacyProvinceCode = "HP-31", FlagActive = "1" },
            new() { ProvinceCode = "48", ProvinceName = "Đà Nẵng", RegionCode = "CENTRAL", StampDutyRate = 10, RegistrationFee = 1000000m, LegacyProvinceCode = "DN-48", FlagActive = "1" },
            new() { ProvinceCode = "92", ProvinceName = "Cần Thơ", RegionCode = "SOUTH", StampDutyRate = 10, RegistrationFee = 1000000m, LegacyProvinceCode = "CT-92", FlagActive = "1" },
            new() { ProvinceCode = "75", ProvinceName = "Đồng Nai", RegionCode = "SOUTH", StampDutyRate = 10, RegistrationFee = 1000000m, LegacyProvinceCode = "DNa-75", FlagActive = "1" }
        })
        {
            if (existingProv.Add(pv.ProvinceCode)) db.MstProvinces.Add(pv);
        }

        var existingSv = db.MstServiceCatalogs.Select(x => x.SerID).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var sv in new MstServiceCatalogEntity[]
        {
            new() { SerID = "SV-PM10K", ServiceName = "Bảo dưỡng định kỳ cấp 10.000 km", ROType = "BDD", ModelCode = "ALL", StandardHours = 1.5, LaborUnitPrice = 420000m, VatRate = 10, MaintenanceKmMilestone = 10000, FlagActive = "1" },
            new() { SerID = "SV-PM20K", ServiceName = "Bảo dưỡng định kỳ cấp 20.000 km", ROType = "BDD", ModelCode = "ALL", StandardHours = 2.5, LaborUnitPrice = 480000m, VatRate = 10, MaintenanceKmMilestone = 20000, FlagActive = "1" },
            new() { SerID = "SV-BRAKE", ServiceName = "Bảo dưỡng & thay má phanh 4 bánh", ROType = "SCC", ModelCode = "ALL", StandardHours = 1.8, LaborUnitPrice = 550000m, VatRate = 10, MaintenanceKmMilestone = 30000, FlagActive = "1" },
            new() { SerID = "SV-ALIGN", ServiceName = "Cân chỉnh góc đặt bánh xe 3D", ROType = "SCC", ModelCode = "TUCSON", StandardHours = 1.0, LaborUnitPrice = 650000m, VatRate = 10, MaintenanceKmMilestone = 20000, FlagActive = "1" },
            new() { SerID = "SV-EVCHK", ServiceName = "Kiểm tra hệ thống pin cao áp & ICCU", ROType = "BDD", ModelCode = "IONIQ5", StandardHours = 1.5, LaborUnitPrice = 750000m, VatRate = 10, MaintenanceKmMilestone = 15000, FlagActive = "1" },
            new() { SerID = "SV-PAINT", ServiceName = "Sơn dặm cản trước chuẩn gốc nước", ROType = "SCD", ModelCode = "ALL", StandardHours = 4.0, LaborUnitPrice = 450000m, VatRate = 10, MaintenanceKmMilestone = 0, FlagActive = "1" }
        })
        {
            if (existingSv.Add(sv.SerID)) db.MstServiceCatalogs.Add(sv);
        }

        var existingParts = db.MstPartCatalogs.Select(x => x.PartID).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var pt in new MstPartCatalogEntity[]
        {
            new() { PartID = "PT-OIL-5W30", PartName = "Dầu động cơ tổng hợp Hyundai 5W30 (4L)", PartGroup = "Dầu nhớt", Unit = "Can", UnitPrice = 920000m, VatRate = 10, MinStockThreshold = 20, WarrantyMonths = 6, FlagActive = "1" },
            new() { PartID = "PT-FILT-OIL", PartName = "Lọc dầu động cơ chính hãng", PartGroup = "Lọc định kỳ", Unit = "Cái", UnitPrice = 240000m, VatRate = 10, MinStockThreshold = 30, WarrantyMonths = 6, FlagActive = "1" },
            new() { PartID = "PT-FILT-AC", PartName = "Lọc gió điều hòa than hoạt tính", PartGroup = "Lọc định kỳ", Unit = "Cái", UnitPrice = 410000m, VatRate = 10, MinStockThreshold = 15, WarrantyMonths = 6, FlagActive = "1" },
            new() { PartID = "PT-PAD-FR", PartName = "Bộ má phanh trước Smartstream", PartGroup = "Hệ thống phanh", Unit = "Bộ", UnitPrice = 1850000m, VatRate = 10, MinStockThreshold = 10, WarrantyMonths = 12, FlagActive = "1" },
            new() { PartID = "PT-TPMS-01", PartName = "Cảm biến áp suất lốp TPMS chính hãng", PartGroup = "Điện - Cảm biến", Unit = "Cái", UnitPrice = 1320000m, VatRate = 10, MinStockThreshold = 8, WarrantyMonths = 24, FlagActive = "1" },
            new() { PartID = "PT-WIPER", PartName = "Cặp gạt mưa trước AeroBlade", PartGroup = "Phụ tùng nhanh", Unit = "Bộ", UnitPrice = 690000m, VatRate = 10, MinStockThreshold = 25, WarrantyMonths = 6, FlagActive = "1" }
        })
        {
            if (existingParts.Add(pt.PartID)) db.MstPartCatalogs.Add(pt);
        }

        var existingDev = db.MobDevices.Select(x => x.DeviceId).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var dv in new MobDeviceRegistryEntity[]
        {
            new() { DeviceId = "DEV-HN01-IP15-01", UserCode = "CVDV01", DealerCode = "HTC.HN01", CustomerMobile = "0981112201", Platform = "IOS", OsVersion = "iOS 18.2", AppVersion = "4.8.2", DeviceModel = "iPhone 15 Pro", PushToken = "apns_tk_hn01_001", MdmStatus = "ACTIVE", LastSeenAt = now, RegisteredAt = "2026-09-01 08:00:00" },
            new() { DeviceId = "DEV-HN01-IPAD-02", UserCode = "SHOWROOM.HN01", DealerCode = "HTC.HN01", Platform = "IPADOS", OsVersion = "iPadOS 18.1", AppVersion = "4.8.2", DeviceModel = "iPad Pro M4 11\"", PushToken = "apns_tk_ipad_002", MdmStatus = "ACTIVE", LastSeenAt = now, RegisteredAt = "2026-09-03 09:00:00" },
            new() { DeviceId = "DEV-HCM01-S24U-03", UserCode = "CVDV02", DealerCode = "HTC.HCM01", CustomerMobile = "0981112202", Platform = "ANDROID", OsVersion = "Android 15", AppVersion = "4.8.2", DeviceModel = "Galaxy S24 Ultra", PushToken = "fcm_tk_hcm01_003", MdmStatus = "ACTIVE", LastSeenAt = now, RegisteredAt = "2026-09-05 10:00:00" },
            new() { DeviceId = "DEV-HN02-A55-04", UserCode = "CVDV03", DealerCode = "HTC.HN02", CustomerMobile = "0981112203", Platform = "ANDROID", OsVersion = "Android 14", AppVersion = "4.8.1", DeviceModel = "Galaxy Tab S9 FE", PushToken = "fcm_tk_hn02_004", MdmStatus = "ACTIVE", LastSeenAt = now, RegisteredAt = "2026-09-10 08:30:00" },
            new() { DeviceId = "DEV-DN01-IP14-05", UserCode = "CVDV04", DealerCode = "HTC.DN01", CustomerMobile = "0981112204", Platform = "IOS", OsVersion = "iOS 17.6", AppVersion = "4.7.9", DeviceModel = "iPhone 14 Plus", PushToken = "apns_tk_dn01_005", MdmStatus = "LOCKED", LastSeenAt = DateTime.Now.AddDays(-2).ToString("yyyy-MM-dd HH:mm:ss"), RegisteredAt = "2026-08-20 11:00:00" },
            new() { DeviceId = "DEV-HP01-CUS-06", UserCode = "CUS1008", DealerCode = "HTC.HP01", CustomerMobile = "0912889900", Platform = "IOS", OsVersion = "iOS 18.2", AppVersion = "4.8.2", DeviceModel = "iPhone 16 Pro Max", PushToken = "apns_tk_hp01_006", MdmStatus = "ACTIVE", LastSeenAt = now, RegisteredAt = "2026-09-18 14:00:00" }
        })
        {
            if (existingDev.Add(dv.DeviceId)) db.MobDevices.Add(dv);
        }

        var existingSync = db.MobSyncConflicts.Select(x => x.ConflictCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var sc in new MobSyncConflictEntity[]
        {
            new() { ConflictCode = "SYNC-CF-001", DeviceId = "DEV-HN01-IP15-01", UserCode = "CVDV01", DealerCode = "HTC.HN01", EntityName = "Ser_RO", RecordKey = "RO-HN01-260919", ClientVersion = 3, ServerVersion = 4, ClientPayloadJson = "{\"StatusCode\":\"INGA\",\"KM\":\"25100\",\"Note\":\"KTV thay lọc gió\"}", ServerPayloadJson = "{\"StatusCode\":\"CEND\",\"KM\":\"25120\",\"Note\":\"Đã nghiệm thu QC\"}", ConflictStatus = "OPEN", CreatedAt = now },
            new() { ConflictCode = "SYNC-CF-002", DeviceId = "DEV-HCM01-S24U-03", UserCode = "CVDV02", DealerCode = "HTC.HCM01", EntityName = "Ser_App", RecordKey = "HTC.HCM01-260929002", ClientVersion = 1, ServerVersion = 2, ClientPayloadJson = "{\"AppTime\":\"10:30\",\"Status\":\"2\"}", ServerPayloadJson = "{\"AppTime\":\"11:00\",\"Status\":\"3\",\"ConvertedRONo\":\"RO-HCM01-260929\"}", ConflictStatus = "OPEN", CreatedAt = now },
            new() { ConflictCode = "SYNC-CF-003", DeviceId = "DEV-HN02-A55-04", UserCode = "CVDV03", DealerCode = "HTC.HN02", EntityName = "Cust_VehicleGarage", RecordKey = "RLUA241BBN0001004", ClientVersion = 2, ServerVersion = 3, ClientPayloadJson = "{\"OdometerKm\":19500}", ServerPayloadJson = "{\"OdometerKm\":19800}", ConflictStatus = "RESOLVED_SERVER", ResolvedBy = "Admin HQ", ResolvedAt = now, CreatedAt = DateTime.Now.AddHours(-5).ToString("yyyy-MM-dd HH:mm:ss") },
            new() { ConflictCode = "SYNC-CF-004", DeviceId = "DEV-HN01-IPAD-02", UserCode = "SHOWROOM.HN01", DealerCode = "HTC.HN01", EntityName = "Crm_Quotation", RecordKey = "QT-2026-0001", ClientVersion = 1, ServerVersion = 2, ClientPayloadJson = "{\"StampDutyRate\":12}", ServerPayloadJson = "{\"StampDutyRate\":0,\"FuelType\":\"BEV\"}", ConflictStatus = "MERGED", ResolvedBy = "CVDV01", ResolvedAt = now, CreatedAt = DateTime.Now.AddDays(-1).ToString("yyyy-MM-dd HH:mm:ss") }
        })
        {
            if (existingSync.Add(sc.ConflictCode)) db.MobSyncConflicts.Add(sc);
        }

        var existingRel = db.MobAppReleases.Select(x => $"{x.Platform}:{x.VersionName}").ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var rl in new MobAppReleaseEntity[]
        {
            new() { Platform = "IOS", VersionName = "4.8.2", BuildNumber = 4820, RolloutPercent = 100, ReleaseStage = "PROD_100", ForceUpdateFlag = false, ReleaseNotes = "Tối ưu đặt hẹn khoang nhanh EM & tích hợp ví điểm QR Loyalty", CrashFreeTargetPct = 99.8, PublishedAt = "2026-09-25 08:00:00" },
            new() { Platform = "ANDROID", VersionName = "4.8.2", BuildNumber = 4821, RolloutPercent = 75, ReleaseStage = "STAGED_25", ForceUpdateFlag = false, ReleaseNotes = "Nâng cấp cảnh báo triệu hồi VIN tự động & đồng bộ ngoại tuyến", CrashFreeTargetPct = 99.4, PublishedAt = "2026-09-28 10:00:00" },
            new() { Platform = "IPADOS", VersionName = "4.9.0-rc1", BuildNumber = 4901, RolloutPercent = 25, ReleaseStage = "BETA", ForceUpdateFlag = false, ReleaseNotes = "Showroom Tablet 360° HD + Tính giá lăn bánh 0% LPTB IONIQ 5", CrashFreeTargetPct = 99.5, PublishedAt = "2026-10-02 09:00:00" },
            new() { Platform = "ANDROID", VersionName = "4.7.9", BuildNumber = 4790, RolloutPercent = 100, ReleaseStage = "PAUSED", ForceUpdateFlag = true, ReleaseNotes = "Bắt buộc nâng cấp lên 4.8.2 để vá lỗi mất kết nối thanh toán", CrashFreeTargetPct = 98.9, PublishedAt = "2026-08-15 08:00:00" }
        })
        {
            if (existingRel.Add($"{rl.Platform}:{rl.VersionName}")) db.MobAppReleases.Add(rl);
        }

        var existingTel = db.MobCrashTelemetries.Select(x => x.EventCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var tl in new MobCrashTelemetryEntity[]
        {
            new() { EventCode = "CR-2026-001", Platform = "ANDROID", AppVersion = "4.8.1", DeviceModel = "Galaxy Tab S9 FE", OsVersion = "Android 14", ScreenName = "OfflineRoSyncWorker", ErrorSummary = "TimeoutException khi đồng bộ ảnh hiện trường > 4MB qua 4G yếu", StackTraceShort = "at MiniMobile.Sync.ImageUploader.UploadAsync(line:142)", Severity = "ERROR", Occurrences = 18, AffectedUsers = 7, LatencyMs = 3420, Status = "OPEN", ReportedAt = now },
            new() { EventCode = "CR-2026-002", Platform = "IOS", AppVersion = "4.7.9", DeviceModel = "iPhone 14 Plus", OsVersion = "iOS 17.6", ScreenName = "LoyaltyQrScanner", ErrorSummary = "AVCaptureSession quyền camera chưa cấp trên iOS 17.6", StackTraceShort = "at LoyaltyQrScanner.startCapture(line:88)", Severity = "WARN", Occurrences = 9, AffectedUsers = 4, LatencyMs = 210, Status = "OPEN", ReportedAt = now },
            new() { EventCode = "CR-2026-003", Platform = "IPADOS", AppVersion = "4.8.2", DeviceModel = "iPad Pro M4 11\"", OsVersion = "iPadOS 18.1", ScreenName = "Showroom360Viewer", ErrorSummary = "Chuyển góc xoay 360 độ mượt < 40ms/frame", StackTraceShort = "telemetry.fps=60", Severity = "WARN", Occurrences = 2, AffectedUsers = 1, LatencyMs = 38, Status = "RESOLVED", ReportedAt = DateTime.Now.AddDays(-1).ToString("yyyy-MM-dd HH:mm:ss") },
            new() { EventCode = "CR-2026-004", Platform = "ANDROID", AppVersion = "4.8.2", DeviceModel = "Galaxy S24 Ultra", OsVersion = "Android 15", ScreenName = "BookingSlotPicker", ErrorSummary = "Nạp lịch khoang xưởng P95 < 160ms", StackTraceShort = "telemetry.ok=true", Severity = "WARN", Occurrences = 1, AffectedUsers = 1, LatencyMs = 152, Status = "RESOLVED", ReportedAt = now },
            new() { EventCode = "CR-2026-005", Platform = "IOS", AppVersion = "4.8.2", DeviceModel = "iPhone 15 Pro", OsVersion = "iOS 18.2", ScreenName = "SupplementOtpModal", ErrorSummary = "HTTP 408 khi gửi OTP duyệt báo giá phát sinh (đã retry OK)", StackTraceShort = "at SupplementApi.verifyOtp(line:54)", Severity = "ERROR", Occurrences = 4, AffectedUsers = 3, LatencyMs = 1850, Status = "OPEN", ReportedAt = now }
        })
        {
            if (existingTel.Add(tl.EventCode)) db.MobCrashTelemetries.Add(tl);
        }

        var existingGw = db.SysGatewayCallLogs.Select(x => x.TraceId).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var g in new SysGatewayCallLogEntity[]
        {
            new() { TraceId = "GW-TR-9001", Endpoint = "/api/v1/mobile-gateway/field-checkin", Method = "POST", DealerCode = "HTC.HN01", DeviceId = "DEV-HN01-IP15-01", HttpStatus = 200, LatencyMs = 42, PayloadSummary = "Check-in lịch hẹn xe 30G-123.45 tại khoang EM-02", CalledAt = now },
            new() { TraceId = "GW-TR-9002", Endpoint = "/api/v1/mobile-gateway/field-capture", Method = "POST", DealerCode = "HTC.HCM01", DeviceId = "DEV-HCM01-S24U-03", IdempotencyKey = "IDEM-HCM-001", HttpStatus = 200, LatencyMs = 68, PayloadSummary = "Ghi nhận lái thử IONIQ 5 tại Đông Sài Gòn", CalledAt = now },
            new() { TraceId = "GW-TR-9003", Endpoint = "/api/AppointmentService/ServiceApp_Get", Method = "POST", DealerCode = "HTC.HN02", DeviceId = "DEV-HN02-A55-04", HttpStatus = 200, LatencyMs = 31, PayloadSummary = "Đồng bộ 14 lịch hẹn dịch vụ xuống máy CVDV", CalledAt = now },
            new() { TraceId = "GW-TR-9004", Endpoint = "/api/Membership/ReqMemberRegisterSave", Method = "POST", DealerCode = "HTC.HP01", DeviceId = "DEV-HP01-CUS-06", HttpStatus = 200, LatencyMs = 89, PayloadSummary = "Nhận hồ sơ eKYC CCCD từ app Hyundai Me", CalledAt = now },
            new() { TraceId = "GW-TR-9005", Endpoint = "/api/HtcHmobile/GetCars", Method = "POST", DealerCode = "HTC.HN01", DeviceId = "DEV-HN01-IPAD-02", HttpStatus = 200, LatencyMs = 27, PayloadSummary = "Tải catalog 9 dòng xe & khung hình 360° Showroom Tablet", CalledAt = now }
        })
        {
            if (existingGw.Add(g.TraceId)) db.SysGatewayCallLogs.Add(g);
        }

        var existingOut = db.SysWebhookOutboxes.Select(x => x.EventCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var ob in new SysWebhookOutboxEntity[]
        {
            new() { EventCode = "OUT-2026-001", EventType = "RO_PAID_LOYALTY_EARN", TargetChannel = "HYUNDAIME_PUSH", TargetKey = "MEM20260001", PayloadJson = "{\"roNo\":\"RO-HN01-260920\",\"points\":240}", Status = "SENT", RetryCount = 0, CreatedAt = now, SentAt = now },
            new() { EventCode = "OUT-2026-002", EventType = "MEMBERSHIP_FINISH", TargetChannel = "ZALO_ZNS", TargetKey = "RQMEMRGCS.HCM01.00002", PayloadJson = "{\"cardNo\":\"HTC-SILV-0002\"}", Status = "SENT", RetryCount = 0, CreatedAt = now, SentAt = now },
            new() { EventCode = "OUT-2026-003", EventType = "SUPPLEMENT_APPROVAL_REQ", TargetChannel = "HYUNDAIME_PUSH", TargetKey = "RO-HN01-261001", PayloadJson = "{\"supplementNo\":\"SUP-2026-001\",\"amount\":1650000}", Status = "PENDING", RetryCount = 0, CreatedAt = now },
            new() { EventCode = "OUT-2026-004", EventType = "RECALL_VIN_ALERT", TargetChannel = "ZALO_ZNS", TargetKey = "KMHKR81AFNU008866", PayloadJson = "{\"campaign\":\"RC-2026-EV01\"}", Status = "SENT", RetryCount = 1, CreatedAt = now, SentAt = now },
            new() { EventCode = "OUT-2026-005", EventType = "VOC_SLA_4H_ALERT", TargetChannel = "EMAIL_MANAGER", TargetKey = "VOC-2026-001", PayloadJson = "{\"dealer\":\"HTC.HP01\",\"slaHours\":4}", Status = "PENDING", RetryCount = 0, CreatedAt = now }
        })
        {
            if (existingOut.Add(ob.EventCode)) db.SysWebhookOutboxes.Add(ob);
        }

        if (!db.SerRoDetails.Any())
        {
            db.SerRoDetails.AddRange(
                new SerRoDetailEntity { ROID = "1001", RONo = "RO-HN01-260919", LineType = "LABOR", ItemCode = "SV-PM10K", ItemName = "Nhân công bảo dưỡng 10.000 km", Qty = 1.5, UnitPrice = 420000m, DiscountPct = 0, VatRate = 10, LineTotal = 693000m, FlagActive = "1" },
                new SerRoDetailEntity { ROID = "1001", RONo = "RO-HN01-260919", LineType = "PART", ItemCode = "PT-OIL-5W30", ItemName = "Dầu động cơ tổng hợp 5W30 (4L)", Qty = 1, UnitPrice = 920000m, DiscountPct = 5, VatRate = 10, LineTotal = 961400m, FlagActive = "1" },
                new SerRoDetailEntity { ROID = "1001", RONo = "RO-HN01-260919", LineType = "PART", ItemCode = "PT-FILT-OIL", ItemName = "Lọc dầu động cơ chính hãng", Qty = 1, UnitPrice = 240000m, DiscountPct = 0, VatRate = 10, LineTotal = 264000m, FlagActive = "1" },
                new SerRoDetailEntity { ROID = "1003", RONo = "RO-HCM01-260925", LineType = "SUBLET", ItemCode = "SV-PAINT", ItemName = "Sơn gò cản trước & thay đèn pha", Qty = 1, UnitPrice = 4500000m, DiscountPct = 0, VatRate = 10, LineTotal = 4950000m, FlagActive = "1" }
            );
        }

        var existingSup = db.SerRoSupplements.Select(x => x.SupplementNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var sp in new SerRoSupplementEntity[]
        {
            new() { SupplementNo = "SUP-2026-001", ROID = "1009", RONo = "RO-HN01-261001", Description = "Phát sinh thay lọc gió điều hòa than hoạt tính & cân bằng động", Amount = 1650000m, ApprovalStatus = "PENDING", CreatedBy = "CVDV01", CreatedAt = now },
            new() { SupplementNo = "SUP-2026-002", ROID = "1004", RONo = "RO-DN01-260926", Description = "Thay cặp gạt mưa trước AeroBlade bị chai cao su", Amount = 690000m, ApprovalStatus = "APPROVED", ApprovedByCustomerAt = now, CreatedBy = "CVDV04", CreatedAt = now }
        })
        {
            if (existingSup.Add(sp.SupplementNo)) db.SerRoSupplements.Add(sp);
        }

        if (!db.SerRoQcChecklists.Any())
        {
            db.SerRoQcChecklists.AddRange(
                new SerRoQcChecklistEntity { ROID = "1002", RONo = "RO-HN01-260920", TorqueCheckOk = true, TirePressureOk = true, EngineBayCleanOk = true, NoDtcFaultOk = true, InspectorName = "Vũ Đình Khang", QcResult = "PASS", Note = "Đạt 100% 4 tiêu chí nghiệm thu xuất xưởng", InspectedAt = "2026-09-20 14:40:00" },
                new SerRoQcChecklistEntity { ROID = "1005", RONo = "RO-HN02-260927", TorqueCheckOk = true, TirePressureOk = true, EngineBayCleanOk = true, NoDtcFaultOk = true, InspectorName = "Nguyễn Hoàng Nam", QcResult = "PASS", Note = "Kiểm tra G-Scan 0 lỗi DTC", InspectedAt = "2026-09-27 11:45:00" }
            );
        }

        var existingVoc = db.SerVocTickets.Select(x => x.TicketNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var vc in new SerVocTicketEntity[]
        {
            new() { TicketNo = "VOC-2026-001", ReviewNo = "CSAT-2026-0004", ROID = "1008", RONo = "RO-HP01-260930", DealerCode = "HTC.HP01", CustomerName = "Bùi Đức Thắng", CustomerMobile = "0912889900", Rating = 3.0, Priority = "HIGH", SlaDueAt = DateTime.Now.AddHours(4).ToString("yyyy-MM-dd HH:mm:ss"), RootCause = "Khách chờ thanh toán cuối giờ lâu hơn dự kiến", Status = "IN_PROGRESS", AssignedTo = "Trưởng CSKH HP01", CreatedAt = now }
        })
        {
            if (existingVoc.Add(vc.TicketNo)) db.SerVocTickets.Add(vc);
        }

        var existingLots = db.CrdPointLots.Select(x => x.LotCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var lt in new CrdPointLotEntity[]
        {
            new() { LotCode = "LOT-2026-001", CardNo = "HTC-PLAT-0001", MemberNo = "MEM20260001", EarnedPoints = 650, RemainingPoints = 650, SourceRef = "RO-HN01-260920", ExpiresAt = "2027-06-30", Status = "ACTIVE", CreatedAt = now },
            new() { LotCode = "LOT-2026-002", CardNo = "HTC-GOLD-0002", MemberNo = "MEM20260002", EarnedPoints = 420, RemainingPoints = 270, SourceRef = "RO-HCM01-260925", ExpiresAt = "2027-03-31", Status = "ACTIVE", CreatedAt = now }
        })
        {
            if (existingLots.Add(lt.LotCode)) db.CrdPointLots.Add(lt);
        }

        var existingAdj = db.CrdPointAdjustRequests.Select(x => x.RequestCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var aj in new CrdPointAdjustReqEntity[]
        {
            new() { RequestCode = "ADJ-2026-001", CardNo = "HTC-PLAT-0001", CustomerName = "Nguyễn Văn An", PointsDelta = 250, Reason = "Bù điểm sự kiện lái thử cuối tuần tại Giải Phóng", MakerName = "CVDV01", Status = "PENDING_APPROVAL", CreatedAt = now },
            new() { RequestCode = "ADJ-2026-002", CardNo = "HTC-GOLD-0002", CustomerName = "Lê Thị Bích Ngọc", PointsDelta = 150, Reason = "Tặng điểm tri ân khách hàng phản hồi CSAT", MakerName = "CVDV02", CheckerName = "Kế toán trưởng", Status = "APPROVED", CreatedAt = now, DecidedAt = now }
        })
        {
            if (existingAdj.Add(aj.RequestCode)) db.CrdPointAdjustRequests.Add(aj);
        }

        var existingTd = db.CrmTestDrives.Select(x => x.BookingNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var td in new CrmTestDriveEntity[]
        {
            new() { BookingNo = "TD-2026-001", CustomerName = "Lê Quang Khải", CustomerMobile = "0904556677", DriverLicenseNo = "010203004455", ModelCode = "IONIQ5", ModelName = "Hyundai IONIQ 5", DealerCode = "HTC.HCM01", PreferredDate = DateTime.Today.AddDays(1).ToString("yyyy-MM-dd"), PreferredTime = "09:30", Status = "CONFIRMED", Note = "Trải nghiệm sạc nhanh & V2L", CreatedAt = now },
            new() { BookingNo = "TD-2026-002", CustomerName = "Nguyễn Thị Mai Anh", CustomerMobile = "0915228899", DriverLicenseNo = "010198007711", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid", DealerCode = "HTC.HN01", PreferredDate = DateTime.Today.AddDays(2).ToString("yyyy-MM-dd"), PreferredTime = "14:00", Status = "NEW", Note = "Lái thử bản Hybrid 7 chỗ cùng gia đình", CreatedAt = now }
        })
        {
            if (existingTd.Add(td.BookingNo)) db.CrmTestDrives.Add(td);
        }

        var existingQt = db.CrmQuotations.Select(x => x.QuoteNo).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var qt in new CrmQuotationEntity[]
        {
            new() { QuoteNo = "QT-2026-001", CustomerName = "Lê Quang Khải", CustomerMobile = "0904556677", ModelCode = "IONIQ5", VersionName = "IONIQ 5 Prestige 72.6 kWh", FuelType = "BEV", ProvinceName = "TP. Hồ Chí Minh", ListPrice = 1450000000m, StampDutyRate = 0, StampDutyAmount = 0m, RegistrationFee = 20000000m, OtherFeesTotal = 15380700m, OnRoadTotal = 1485380700m, PromoNote = "Miễn 100% LPTB xe điện BEV theo NĐ 51/2025/NĐ-CP", Status = "SENT", DealerCode = "HTC.HCM01", CreatedAt = now },
            new() { QuoteNo = "QT-2026-002", CustomerName = "Nguyễn Thị Mai Anh", CustomerMobile = "0915228899", ModelCode = "TUCSON", VersionName = "Tucson 1.6 Turbo HTRAC", FuelType = "ICE", ProvinceName = "Hà Nội", ListPrice = 979000000m, StampDutyRate = 12, StampDutyAmount = 117480000m, RegistrationFee = 20000000m, OtherFeesTotal = 15380700m, OnRoadTotal = 1131860700m, PromoNote = "Tặng gói bảo dưỡng 20.000 km", Status = "DRAFT", DealerCode = "HTC.HN01", CreatedAt = now }
        })
        {
            if (existingQt.Add(qt.QuoteNo)) db.CrmQuotations.Add(qt);
        }

        if (!db.SysAuditLogs.Any())
        {
            db.SysAuditLogs.AddRange(
                new SysAuditLogEntity { Actor = "admin@minimobile.vn", Action = "SEED_WAVE23", EntityType = "System", EntityKey = "MINI-MOBILE", Summary = "Khởi tạo hạ tầng Mobile Platform, MDM, Sync Queue & 10 BI Engine", CreatedAt = now },
                new SysAuditLogEntity { Actor = "CVDV02", Action = "APPROVE_LOYALTY_ADJ", EntityType = "Crd_Card", EntityKey = "HTC-GOLD-0002", Summary = "Duyệt bù +150 điểm tri ân phản hồi CSAT", CreatedAt = now }
            );
        }
    }
}
