using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using MiniMobile.Models;

namespace MiniMobile.Data;

/// <summary>
/// Khởi tạo lược đồ SQLite an toàn (chống bẫy #28 EnsureCreated() NO-OP khi DB cũ đã tồn tại)
/// và nạp dữ liệu mẫu chuẩn tiếng Việt có dấu cho toàn bộ 23 bảng/nghiệp vụ.
/// </summary>
public static class Seeder
{
    public static void Initialize(AppDbContext db)
    {
        db.Database.EnsureCreated();
        if (db.Database.IsSqlite()) MigrateSqliteAuto(db);
        SeedIfEmpty(db);
    }

    /// <summary>
    /// Bẫy #28: EnsureCreated() bỏ qua nếu tệp DB đã có sẵn.
    /// Hàm này duyệt toàn bộ EF Model:
    ///   - Tạo bảng còn thiếu bằng CREATE TABLE IF NOT EXISTS
    ///   - Thêm cột còn thiếu bằng ALTER TABLE ... ADD COLUMN (idempotent)
    /// </summary>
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
                var pkCols = et.FindPrimaryKey()?.Properties.Select(p => p.GetColumnName()).ToHashSet(StringComparer.OrdinalIgnoreCase)
                             ?? new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                if (!existingTables.Contains(tableName))
                {
                    var colDefs = props.Select(p =>
                    {
                        var colName = p.GetColumnName();
                        var sqlType = MapSqliteType(p.ClrType);
                        var isSingleIntPk = pkCols.Count == 1 && pkCols.Contains(colName) && (p.ClrType == typeof(int) || p.ClrType == typeof(long));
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

    private static void SeedIfEmpty(AppDbContext db)
    {
        // 1. Ser_App (2 đã xác nhận AppStatus='2', 1 chờ xác nhận AppStatus='1' để kiểm guard :1006)
        if (!db.SerApps.Any())
        {
            db.SerApps.AddRange(
                new SerAppEntity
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
                new SerAppEntity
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
                new SerAppEntity
                {
                    AppCode = "APP003", AppNo = "HTC.HN01-260927003", AppStatus = "1", Source = "HYUNDAIME",
                    CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", CustomerMobile = "0903112233",
                    CustomerIDCardNo = "001090005678", CustomerAddress = "88 Láng Hạ, Đống Đa, Hà Nội",
                    PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003", TradeMarkCode = "HYUNDAI",
                    ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp",
                    AppDateTime = "2026-10-02 10:30:00", AppTime = "10:30", CusRequest = "Chờ xác nhận lịch hẹn từ đại lý",
                    CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HN01",
                    CreateDateTime = "2026-09-27 11:00", LogLUDTime = "2026-09-27 11:05:00"
                }
            );
        }

        // 2. Dls_DealCustomer (GetCustomersBoughtCar)
        if (!db.DlsDealCustomers.Any())
        {
            db.DlsDealCustomers.AddRange(
                new DlsDealCustomerEntity
                {
                    DealNo = "DL202609001", CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An",
                    CustomerMobile = "0912345678", DealDate = "2026-09-10", CustomerIDCardNo = "001085001234",
                    CustomerGender = "M", CustomerAddress = "12 Trần Duy Hưng, Cầu Giấy, Hà Nội",
                    PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI",
                    ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt", DealerCode = "HTC.HN01",
                    CreateDateTime = "2026-09-10 09:00:00", LogLUDateTime = "2026-09-10 15:30:00"
                },
                new DlsDealCustomerEntity
                {
                    DealNo = "DL202609002", CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc",
                    CustomerMobile = "0988776655", DealDate = "2026-09-15", CustomerIDCardNo = "079092004321",
                    CustomerGender = "F", CustomerAddress = "45 Nguyễn Văn Linh, Quận 7, TP.HCM",
                    PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002", TradeMarkCode = "HYUNDAI",
                    ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid", DealerCode = "HTC.HCM01",
                    CreateDateTime = "2026-09-15 10:00:00", LogLUDateTime = "2026-09-15 16:45:00"
                }
            );
        }

        // 3. Ser_RO (GetCustomersUsedService, GetServiceReminders, GetSerRoService)
        // Gồm: 2 RO cho cùng (30G-123.45, HTC.HN01) với ROID 1001 và 1002 để test guard Max(ROID) của GetServiceReminders;
        // 1 RO làm lại (IsReRepair='1') và 1 RO chưa kết thúc (INGA) để test guard GetCustomersUsedService & StatusName của GetSerRoService.
        if (!db.SerRos.Any())
        {
            db.SerRos.AddRange(
                new SerRoEntity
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
                new SerRoEntity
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
                new SerRoEntity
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
                new SerRoEntity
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
                }
            );
        }

        // 4. Crd_Card (GetMembershipCards 39 cột + GetExpirationPoints 9 cột)
        if (!db.CrdCards.Any())
        {
            db.CrdCards.AddRange(
                new CrdCardEntity
                {
                    MemberNo = "MEM20260001", CardNo = "HTC-PLAT-0001", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim",
                    CardSourceCode = "HYUNDAIME", PointsInThePeriod = 1520, TotalAmountMember = 95000000, TotalSpentAmountMember = 12000000,
                    Balance = 83000000, PointAvail = 1250, PointTotal = 1520, AmountChTotal = 1250000,
                    CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An", CustomerIDCardNo = "001085001234",
                    CustomerGender = "M", DateOfBirth = "1985-04-12", CustomerMobile = "0912345678",
                    CustomerAddress = "12 Trần Duy Hưng, Cầu Giấy, Hà Nội", ProvinceCode = "01", ProvinceName = "Hà Nội",
                    DistrictCode = "005", DistrictName = "Quận Cầu Giấy", PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001",
                    TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt",
                    EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", CardStatus = "ACTIVE", MemberStatus = "ACTIVE",
                    DealerCode = "HTC.HN01", CreateDateTime = "2026-01-02 09:00:00", LogLUDateTime = "2026-09-25 14:00:00",
                    DeletionDateTime = null, Remark = "Khách hàng VIP năm 2026", DeletionStatus = "0",
                    RegistrationDate = "2026-01-02", PointPurchaseAddCar = 500, PointBonus = 200, QtyVisitAvail = 4
                },
                new CrdCardEntity
                {
                    MemberNo = "MEM20260002", CardNo = "HTC-GOLD-0002", CardType = "GOLD", CardTypeName = "Hạng Vàng",
                    CardSourceCode = "DMS", PointsInThePeriod = 840, TotalAmountMember = 48000000, TotalSpentAmountMember = 5000000,
                    Balance = 43000000, PointAvail = 640, PointTotal = 840, AmountChTotal = 640000,
                    CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc", CustomerIDCardNo = "079092004321",
                    CustomerGender = "F", DateOfBirth = "1992-08-20", CustomerMobile = "0988776655",
                    CustomerAddress = "45 Nguyễn Văn Linh, Quận 7, TP.HCM", ProvinceCode = "79", ProvinceName = "TP. Hồ Chí Minh",
                    DistrictCode = "778", DistrictName = "Quận 7", PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002",
                    TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid",
                    EffDateStart = "2026-02-01", EffDateEnd = "2027-01-31", CardStatus = "ACTIVE", MemberStatus = "ACTIVE",
                    DealerCode = "HTC.HCM01", CreateDateTime = "2026-02-01 10:00:00", LogLUDateTime = "2026-09-26 11:00:00",
                    DeletionDateTime = null, Remark = "Hội viên Vàng", DeletionStatus = "0",
                    RegistrationDate = "2026-02-01", PointPurchaseAddCar = 0, PointBonus = 100, QtyVisitAvail = 3
                },
                new CrdCardEntity
                {
                    MemberNo = "MEM20260003", CardNo = "HTC-SILV-0003", CardType = "SILVER", CardTypeName = "Hạng Bạc",
                    CardSourceCode = "HYUNDAIME", PointsInThePeriod = 310, TotalAmountMember = 15000000, TotalSpentAmountMember = 1000000,
                    Balance = 14000000, PointAvail = 210, PointTotal = 310, AmountChTotal = 210000,
                    CustomerCode = "CUS1003", CustomerName = "Đỗ Hoàng Long", CustomerIDCardNo = "001090005678",
                    CustomerGender = "M", DateOfBirth = "1990-11-05", CustomerMobile = "0903112233",
                    CustomerAddress = "88 Láng Hạ, Đống Đa, Hà Nội", ProvinceCode = "01", ProvinceName = "Hà Nội",
                    DistrictCode = "006", DistrictName = "Quận Đống Đa", PlateNo = "30H-555.66", VIN = "RLUA241BBN0001003",
                    TradeMarkCode = "HYUNDAI", ModelCode = "CRETA", ModelName = "Hyundai Creta Cao cấp",
                    EffDateStart = "2026-03-01", EffDateEnd = "2027-02-28", CardStatus = "ACTIVE", MemberStatus = "ACTIVE",
                    DealerCode = "HTC.HN01", CreateDateTime = "2026-03-01 08:30:00", LogLUDateTime = "2026-09-27 09:15:00",
                    DeletionDateTime = null, Remark = "Hội viên mới", DeletionStatus = "0",
                    RegistrationDate = "2026-03-01", PointPurchaseAddCar = 0, PointBonus = 50, QtyVisitAvail = 1
                }
            );
        }

        // 5. Mst_CardType (GetMembershipRanks)
        if (!db.MstCardTypes.Any())
        {
            db.MstCardTypes.AddRange(
                new MstCardTypeEntity { CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim", CreateDateTime = "2025-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00", DeletionStatus = "0", FlagActive = "1" },
                new MstCardTypeEntity { CardType = "GOLD", CardTypeName = "Hạng Vàng", CreateDateTime = "2025-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00", DeletionStatus = "0", FlagActive = "1" },
                new MstCardTypeEntity { CardType = "SILVER", CardTypeName = "Hạng Bạc", CreateDateTime = "2025-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00", DeletionStatus = "0", FlagActive = "1" }
            );
        }

        // 6. Crd_CardTransaction (GetPointsHistory + GetUsedBenefitsHistory)
        if (!db.CrdCardTransactions.Any())
        {
            db.CrdCardTransactions.AddRange(
                new CrdCardTransactionEntity
                {
                    AutoId = "TX202609001", RefCode = "RO-HN01-260920", DealPointType = "SERVICE",
                    CardNo = "HTC-PLAT-0001", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim",
                    PointChTotal = 350, AmountChTotal = 350000, CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An",
                    PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI",
                    ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt",
                    CreateDateTime = "2026-09-20 15:00:00", LogLUDateTime = "2026-09-20 15:05:00",
                    DeletionStatus = "0", DealerCode = "HTC.HN01", Email = "cvdv01@htc.vn", MemberNo = "MEM20260001",
                    AmountChAfter = 83000000, PointChRankTotal = 350, PointExpiryDTime = "2027-09-20 23:59:59",
                    AmountRef = 3520000, DiscountAmount = 0, QtyPrUsed = 0, QtyBenefitUsed = 0
                },
                new CrdCardTransactionEntity
                {
                    AutoId = "TX202609002", RefCode = "RO-HCM01-260925", DealPointType = "DISCOUNTRO",
                    CardNo = "HTC-GOLD-0002", CardType = "GOLD", CardTypeName = "Hạng Vàng",
                    PointChTotal = 0, AmountChTotal = -500000, CustomerCode = "CUS1002", CustomerName = "Lê Thị Bích Ngọc",
                    PlateNo = "51K-678.90", VIN = "RLUA241BBN0001002", TradeMarkCode = "HYUNDAI",
                    ModelCode = "SANTAFE", ModelName = "Hyundai Santa Fe Hybrid",
                    CreateDateTime = "2026-09-25 16:20:00", LogLUDateTime = "2026-09-25 16:25:00",
                    DeletionStatus = "0", DealerCode = "HTC.HCM01", Email = "cvdv02@htc.vn", MemberNo = "MEM20260002",
                    AmountChAfter = 43000000, PointChRankTotal = 0, PointExpiryDTime = "2027-09-25 23:59:59",
                    AmountRef = 0, DiscountAmount = 500000, QtyPrUsed = 0, QtyBenefitUsed = 0
                },
                new CrdCardTransactionEntity
                {
                    AutoId = "TX202609003", RefCode = "PRM-HN01-260926", DealPointType = "PRPROGRAM",
                    CardNo = "HTC-PLAT-0001", CardType = "PLATINUM", CardTypeName = "Hạng Bạch Kim",
                    PointChTotal = 0, AmountChTotal = 0, CustomerCode = "CUS1001", CustomerName = "Nguyễn Văn An",
                    PlateNo = "30G-123.45", VIN = "RLUA241BBN0001001", TradeMarkCode = "HYUNDAI",
                    ModelCode = "TUCSON", ModelName = "Hyundai Tucson 2.0 Đặc biệt",
                    CreateDateTime = "2026-09-26 10:00:00", LogLUDateTime = "2026-09-26 10:15:00",
                    DeletionStatus = "0", DealerCode = "HTC.HN01", Email = "cvdv01@htc.vn", MemberNo = "MEM20260001",
                    PrProgramCode = "PR-OIL-2026", PrProgramName = "Miễn phí thay lọc dầu động cơ",
                    Qty = 2, QtyPrUsed = 1, QtyBenefitUsed = 1, UsePrmDTime = "2026-09-26 10:10:00"
                }
            );
        }

        // 7. Mst_Program (GetBenefits — kiểm công thức PointRatio)
        if (!db.MstPrograms.Any())
        {
            db.MstPrograms.AddRange(
                new MstProgramEntity
                {
                    ProgramCode = "BIRTH-2026", ProgramName = "Quà tặng sinh nhật Bạch Kim",
                    ProgramDesc = "Tặng 500 điểm và voucher bảo dưỡng sinh nhật", DealPointType = "BIRTHDAY",
                    CardType = "PLATINUM", ProgramType = "BIRTHDAY", Qty = 0, Point = 500, AmountUnit = 1000,
                    EffDateStart = "2026-01-01", EffDateEnd = "2100-01-01", FlagActive = "1", DealerCode = "HTC.HN01",
                    DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-10 08:00:00",
                    PointRatio = 0.5, DiscountRate = 0, Unit = "", VoucherExpireDays = 30, ModelCode = "ALL"
                },
                new MstProgramEntity
                {
                    ProgramCode = "SV-PLAT-2026", ProgramName = "Chiết khấu dịch vụ Bạch Kim",
                    ProgramDesc = "Chiết khấu 10% công bảo dưỡng & tích điểm dịch vụ", DealPointType = "SERVICE",
                    CardType = "PLATINUM", ProgramType = "SERVICE", Qty = 0, Point = 0, AmountUnit = 1000,
                    EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", FlagActive = "1", DealerCode = "HTC.HN01",
                    DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-12 09:00:00",
                    PointRatio = 0.15, DiscountRate = 10, Unit = "", VoucherExpireDays = 0, ModelCode = "TUCSON"
                },
                new MstProgramEntity
                {
                    ProgramCode = "PR-OIL-2026", ProgramName = "Miễn phí thay lọc dầu động cơ",
                    ProgramDesc = "Tặng 2 lần thay lọc dầu miễn phí mỗi năm", DealPointType = "PRPROGRAM",
                    CardType = "PLATINUM", ProgramType = "PRPROGRAM", Qty = 2, Point = 0, AmountUnit = 100,
                    EffDateStart = "2026-01-01", EffDateEnd = "2026-12-31", FlagActive = "1", DealerCode = "HTC.HN01",
                    DeletionStatus = "0", CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 10:00:00",
                    PointRatio = 0.01, DiscountRate = 0, Unit = "Lần", VoucherExpireDays = 0, ModelCode = "ALL"
                }
            );
        }

        // 8. Crd_Member (GetUpgradeCardConditions)
        if (!db.CrdMembers.Any())
        {
            db.CrdMembers.AddRange(
                new CrdMemberEntity
                {
                    MemberNo = "MEM20260001", DLCode = "HTC.HN01", CardNo = "HTC-PLAT-0001", CardType = "PLATINUM",
                    QtyVisitAvail = 4, PointAvail = 1520, MaxServicesInThePeriod = 6, MaxPointsInThePeriod = 2000,
                    LogLUDateTime = "2026-09-25 14:00:00"
                },
                new CrdMemberEntity
                {
                    MemberNo = "MEM20260002", DLCode = "HTC.HCM01", CardNo = "HTC-GOLD-0002", CardType = "GOLD",
                    QtyVisitAvail = 3, PointAvail = 840, MaxServicesInThePeriod = 4, MaxPointsInThePeriod = 1200,
                    LogLUDateTime = "2026-09-26 11:00:00"
                }
            );
        }

        // 9. Crd_MemberDiscountTransaction (GetMemberDiscountTransactions)
        if (!db.CrdMemberDiscountTransactions.Any())
        {
            db.CrdMemberDiscountTransactions.AddRange(
                new CrdMemberDiscountTransactionEntity
                {
                    AutoId = "DC202609001", RefNo = "RO-HN01-260920", DLCode = "HTC.HN01",
                    MemberNo = "MEM20260001", CardNo = "HTC-PLAT-0001", CardTypeUse = "PLATINUM", CardTypeName = "Hạng Bạch Kim",
                    DealPointType = "DISCOUNTRO", PolicyCode = "SV-PLAT-2026", PolicyDiscountRate = 10,
                    AmountForDC = 3200000, PointChTotal = 320000, MemberName = "Nguyễn Văn An",
                    PlateNo = "30G-123.45", TradeMarkCode = "HYUNDAI", ModelCode = "TUCSON",
                    CreateDate = "2026-09-20 14:35:00", LogLUDateTime = "2026-09-20 14:40:00"
                },
                new CrdMemberDiscountTransactionEntity
                {
                    AutoId = "DC202609002", RefNo = "RO-HCM01-260925", DLCode = "HTC.HCM01",
                    MemberNo = "MEM20260002", CardNo = "HTC-GOLD-0002", CardTypeUse = "GOLD", CardTypeName = "Hạng Vàng",
                    DealPointType = "DISCOUNTRO", PolicyCode = "SV-GOLD-2026", PolicyDiscountRate = 5,
                    AmountForDC = 5000000, PointChTotal = 250000, MemberName = "Lê Thị Bích Ngọc",
                    PlateNo = "51K-678.90", TradeMarkCode = "HYUNDAI", ModelCode = "SANTAFE",
                    CreateDate = "2026-09-25 16:05:00", LogLUDateTime = "2026-09-25 16:10:00"
                }
            );
        }

        // 10. Mst_RankPolicy (GetMstRankPolicy)
        if (!db.MstRankPolicies.Any())
        {
            db.MstRankPolicies.AddRange(
                new MstRankPolicyEntity
                {
                    RankPolicyCode = "RP-PLAT-2026", DLCode = "HTC.HN01", CardType = "PLATINUM",
                    Value = 50000000, PointUpBegin = 1200, QtyVisitUpBegin = 4, PointKeepBegin = 800, QtyVisitKeepBegin = 2,
                    QtyMonth = 12, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00"
                },
                new MstRankPolicyEntity
                {
                    RankPolicyCode = "RP-GOLD-2026", DLCode = "HTC.HN01", CardType = "GOLD",
                    Value = 20000000, PointUpBegin = 600, QtyVisitUpBegin = 2, PointKeepBegin = 400, QtyVisitKeepBegin = 1,
                    QtyMonth = 12, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 08:00:00"
                }
            );
        }

        // 11. Crd_Card_CalcRank (GetCardRankExpect)
        if (!db.CrdCardCalcRanks.Any())
        {
            db.CrdCardCalcRanks.AddRange(
                new CrdCardCalcRankEntity
                {
                    MemberNo = "MEM20260002", CardNo = "HTC-GOLD-0002", CardType = "GOLD", CardTypeName = "Hạng Vàng",
                    CardSourceCode = "DMS", PointCardRank = 1300, QtyVisitAvail = 4,
                    EffDateStart = "2026-02-01", EffDateEnd = "2027-01-31", CardStatus = "ACTIVE", MemberStatus = "ACTIVE",
                    DLCodeRegis = "HTC.HCM01", CardTypeUseExpect = "PLATINUM", RankActionType = "",
                    QtyVisitUpBegin = 4, PointUpBegin = 1200, QtyVisitKeepBegin = 2, PointKeepBegin = 600,
                    LogLUDateTime = "2026-09-26 12:00:00"
                },
                new CrdCardCalcRankEntity
                {
                    MemberNo = "MEM20260003", CardNo = "HTC-SILV-0003", CardType = "SILVER", CardTypeName = "Hạng Bạc",
                    CardSourceCode = "HYUNDAIME", PointCardRank = 310, QtyVisitAvail = 1,
                    EffDateStart = "2026-03-01", EffDateEnd = "2027-02-28", CardStatus = "ACTIVE", MemberStatus = "ACTIVE",
                    DLCodeRegis = "HTC.HN01", CardTypeUseExpect = "SILVER", RankActionType = "",
                    QtyVisitUpBegin = 2, PointUpBegin = 600, QtyVisitKeepBegin = 1, PointKeepBegin = 200,
                    LogLUDateTime = "2026-09-27 09:30:00"
                }
            );
        }

        // 12. Req_MemberRegister (MembershipController)
        if (!db.ReqMemberRegisters.Any())
        {
            db.ReqMemberRegisters.Add(new ReqMemberRegisterEntity
            {
                ReqMemberRegisterCodeSys = "RQMEMRGCS.HN01.00001", NetworkID = "6403834000", OrgID = "6403834000",
                ReqMemberRegisterCode = "DKHV-2026-0001", ReqMemberRegisterCodeOS = "MMP202609250001",
                DLCodeRegis = "HTC.HN01", RegisterDate = "2026-09-25", VIN = "RLUA241BBN0001099",
                CarNo = "30K-999.88", TradeMarkName = "HYUNDAI", ModelName = "Hyundai Palisade",
                CustomerName = "Trần Thị Minh Châu", CustomerPhoneNo = "0919888777", CustomerDateOfBirth = "1988-05-19",
                CustomerIDNo = "001188009988", CustomerEmail = "minhchau@example.com",
                CustomerAddress = "105 Nguyễn Chí Thanh, Đống Đa, Hà Nội", GenderCode = "F", GenderName = "Nữ",
                ProvinceCode = "01", ProvinceName = "Hà Nội", DistrictCode = "006", DistrictName = "Quận Đống Đa",
                MemberNoIntro = "MEM20260001", FlagIsSyncDMS = "0",
                CreateDTimeUTC = "2026-09-25 03:00:00", CreateBy = "SA.OS.HM",
                LUDTimeUTC = "2026-09-25 03:00:00", LUBy = "SA.OS.HM",
                ReqMemberRegisterStatus = "PENDING", Remark = "Đăng ký qua ứng dụng HyundaiMe",
                LogLUDTimeUTC = "2026-09-25 03:00:00", LogLUBy = "SA.OS.HM"
            });
        }

        // 13. HtcHmobileController — HTCWeb_News, HTCTablet_News, Fees, Cars, Images360
        if (!db.HtcWebNews.Any())
        {
            db.HtcWebNews.AddRange(
                new HtcWebNewsEntity
                {
                    Title = "Hyundai Thành Công ra mắt Santa Fe thế hệ mới 2026",
                    Description = "Thiết kế vuông vức đột phá cùng động cơ Hybrid tiết kiệm nhiên liệu.",
                    TypeId = 1, Type = "Tin sản phẩm", DealerCode = "HTC", DealerName = "Hyundai Thành Công Việt Nam",
                    Content = "<p>Hyundai Santa Fe 2026 chính thức mở bán tại hệ thống đại lý toàn quốc.</p>",
                    Image = "/images/news/santafe-2026.jpg", DeletionStatus = 0, FlagActive = 1,
                    CreateDateTime = "2026-09-10 08:00:00", LogLUDateTime = "2026-09-10 09:00:00", PublishDateTime = "2026-09-10 10:00:00"
                },
                new HtcWebNewsEntity
                {
                    Title = "Ưu đãi bảo dưỡng mùa thu 2026 — giảm 15% phụ tùng chính hãng",
                    Description = "Áp dụng cho toàn bộ hội viên HyundaiMe đặt hẹn trước qua ứng dụng.",
                    TypeId = 2, Type = "Khuyến mãi dịch vụ", DealerCode = "HTC.HN01", DealerName = "Hyundai Giải Phóng",
                    Content = "<p>Đặt lịch bảo dưỡng qua MiniMobile nhận ngay ưu đãi 15%.</p>",
                    Image = "/images/news/service-autumn.jpg", DeletionStatus = 0, FlagActive = 1,
                    CreateDateTime = "2026-09-20 08:00:00", LogLUDateTime = "2026-09-20 09:00:00", PublishDateTime = "2026-09-20 10:00:00"
                }
            );
        }

        if (!db.HtcTabletNews.Any())
        {
            db.HtcTabletNews.Add(new HtcTabletNewsEntity
            {
                Title = "Tài liệu bán hàng iPad — So sánh Tucson & đối thủ phân khúc C-SUV",
                Description = "Bảng thông số nổi bật dành cho tư vấn bán hàng showroom.",
                TypeId = 10, Type = "Tài liệu Tablet", DealerCode = "HTC", DealerName = "Hyundai Thành Công",
                Content = "<p>Điểm vượt trội của Hyundai Tucson 2026 về gói an toàn SmartSense.</p>",
                Image = "/images/tablet/tucson-deck.jpg", DeletionStatus = 0, FlagActive = 1,
                CreateDateTime = "2026-09-18 08:00:00", LogLUDateTime = "2026-09-18 08:30:00"
            });
        }

        if (!db.HtcWebLocationDiscounts.Any())
        {
            db.HtcWebLocationDiscounts.AddRange(
                new HtcWebLocationDiscountEntity { Name = "Hà Nội", StampDuty = 12, RegistrationFee = 20000000m, Unit = "VNĐ", Order = 1, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
                new HtcWebLocationDiscountEntity { Name = "TP. Hồ Chí Minh", StampDuty = 10, RegistrationFee = 20000000m, Unit = "VNĐ", Order = 2, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
                new HtcWebLocationDiscountEntity { Name = "Tỉnh / Thành phố khác", StampDuty = 10, RegistrationFee = 1000000m, Unit = "VNĐ", Order = 3, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" }
            );
        }

        if (!db.HtcWebPriceOptions.Any())
        {
            db.HtcWebPriceOptions.AddRange(
                new HtcWebPriceOptionEntity { FeeName = "Phí bảo trì đường bộ (1 năm)", FeeValue = 1560000m, Unit = "VNĐ", Order = 1, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
                new HtcWebPriceOptionEntity { FeeName = "Bảo hiểm TNDS bắt buộc", FeeValue = 480700m, Unit = "VNĐ", Order = 2, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" },
                new HtcWebPriceOptionEntity { FeeName = "Phí đăng kiểm lưu hành", FeeValue = 340000m, Unit = "VNĐ", Order = 3, FlagActive = 1, CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-01 00:00:00" }
            );
        }

        if (!db.HtcWebProducts.Any())
        {
            db.HtcWebProducts.AddRange(
                new HtcWebProductEntity
                {
                    CategoryId = 1, CategoryName = "SUV", Name = "Hyundai Tucson", ModelCode = "TUCSON",
                    Slogan = "Khai mở giới hạn", ShortDescription = "SUV hạng C với công nghệ Hyundai SmartSense",
                    Image = "/images/cars/tucson.png", Thumbnail = "/images/cars/tucson-thumb.png", Catalog = "/catalogs/tucson.pdf",
                    CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1
                },
                new HtcWebProductEntity
                {
                    CategoryId = 1, CategoryName = "SUV", Name = "Hyundai Santa Fe", ModelCode = "SANTAFE",
                    Slogan = "Sống trọn đam mê", ShortDescription = "SUV 7 chỗ cao cấp thế hệ mới",
                    Image = "/images/cars/santafe.png", Thumbnail = "/images/cars/santafe-thumb.png", Catalog = "/catalogs/santafe.pdf",
                    CreateDateTime = "2026-01-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00", FlagActive = 1, HasTestDrive = 1
                }
            );
            db.SaveChanges();
            var tucsonId = db.HtcWebProducts.First(x => x.ModelCode == "TUCSON").Id;
            var santafeId = db.HtcWebProducts.First(x => x.ModelCode == "SANTAFE").Id;

            db.HtcWebProperties.Add(new HtcWebPropertyEntity
            {
                CarId = tucsonId, Title = "Ngoại thất Parametric Dynamics",
                HtmlForPC = "<div>Đèn định vị ẩn lưới tản nhiệt đặc trưng</div>",
                HtmlForMobileWeb = "<div>Đèn định vị LED ẩn</div>",
                HtmlForMobileApp = "Đèn định vị LED ẩn lưới tản nhiệt",
                Order = 1, FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00"
            });

            var ver1 = new HtcWebVersionEntity
            {
                CarId = tucsonId, VersionName = "Tucson 2.0 Xăng Đặc biệt", Price = 859000000m,
                Unit = "VNĐ", Capacity = 2.0, Gear = "6AT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00"
            };
            var ver2 = new HtcWebVersionEntity
            {
                CarId = santafeId, VersionName = "Santa Fe Calligraphy Turbo", Price = 1365000000m,
                Unit = "VNĐ", Capacity = 2.5, Gear = "8DCT", FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00"
            };
            db.HtcWebVersions.AddRange(ver1, ver2);

            var spec1 = new HtcWebSpecEntity { Name = "Động cơ & Vận hành", SpecType = "ENGINE", Order = 1, FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00" };
            db.HtcWebSpecs.Add(spec1);
            db.SaveChanges();

            db.HtcWebSpecDetails.Add(new HtcWebSpecDetailEntity
            {
                Id = "SD-001", SpecId = spec1.Id, VersionId = ver1.Id, Name = "Công suất cực đại",
                Value = "156 mã lực @ 6.200 vòng/phút", Order = 1, FlagActive = 1, LogLUDateTime = "2026-09-15 08:00:00"
            });

            db.HtcWebColors.AddRange(
                new HtcWebColorEntity
                {
                    CarId = tucsonId, Color = 1, ColorName = "Trắng ngọc trai",
                    Image = "/images/cars/tucson-white.png",
                    Image360ListJson = "[\"/images/360/tucson-white-01.png\",\"/images/360/tucson-white-02.png\",\"/images/360/tucson-white-03.png\"]",
                    FlagActive = 1, CreateDateTime = "2026-09-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00"
                },
                new HtcWebColorEntity
                {
                    CarId = santafeId, Color = 2, ColorName = "Đen huyền bí",
                    Image = "/images/cars/santafe-black.png",
                    Image360ListJson = "[\"/images/360/santafe-black-01.png\",\"/images/360/santafe-black-02.png\"]",
                    FlagActive = 1, CreateDateTime = "2026-09-01 00:00:00", LogLUDateTime = "2026-09-15 08:00:00"
                }
            );
        }

        db.SaveChanges();
    }
}
