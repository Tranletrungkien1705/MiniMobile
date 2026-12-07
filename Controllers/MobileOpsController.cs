using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;

namespace MiniMobile.Controllers;

/// <summary>
/// API vận hành bổ trợ cho React 18 SPA Hyundai Me · Mobile Ops:
/// <list type="bullet">
///   <item>Dashboard KPI tổng hợp &amp; chuỗi dữ liệu biểu đồ từ 23 bảng CSDL (SQLite/PostgreSQL)</item>
///   <item>Danh mục Popup Picker cho các mã khóa ngoại (Đại lý, Model, Khách hàng, Thẻ, Hạng thẻ, CVDV, Chương trình)</item>
///   <item>CRUD &amp; workflow đầy đủ cho <c>Dls_DealCustomer</c>, <c>Ser_RO</c>, <c>Crd_Card</c>, <c>Mst_Program</c>, <c>HTCWeb_News</c></item>
/// </list>
/// </summary>
[ApiController]
[Route("api/ops")]
public class MobileOpsController(AppDbContext db) : ControllerBase
{
    /// <summary>
    /// Tổng hợp toàn bộ chỉ số KPI điều hành, chuỗi dữ liệu biểu đồ và danh sách chờ duyệt cho màn hình Dashboard.
    /// </summary>
    /// <returns>Đối tượng JSON chứa <c>kpis</c>, <c>opsVolumeSeries</c>, <c>cardRankBreakdown</c>, <c>pendingApps</c>, <c>pendingRegs</c> và <c>recentRos</c>.</returns>
    [HttpGet("dashboard")]
    [HttpGet("/api/v1/dashboard")]
    public async Task<IActionResult> GetDashboard()
    {
        var apps = await db.SerApps.AsNoTracking().ToListAsync();
        var regs = await db.ReqMemberRegisters.AsNoTracking().ToListAsync();
        var deals = await db.DlsDealCustomers.AsNoTracking().ToListAsync();
        var ros = await db.SerRos.AsNoTracking().ToListAsync();
        var cards = await db.CrdCards.AsNoTracking().ToListAsync();
        var programs = await db.MstPrograms.AsNoTracking().ToListAsync();
        var products = await db.HtcWebProducts.AsNoTracking().ToListAsync();
        var webNews = await db.HtcWebNews.AsNoTracking().CountAsync();
        var tabNews = await db.HtcTabletNews.AsNoTracking().CountAsync();
        var txPoints = await db.CrdCardTransactions.AsNoTracking().ToListAsync();

        var totalRoRevenue = ros.Sum(HtcMobileGuards.CalcCustomerServiceFee);
        var totalPointsAvail = cards.Sum(c => c.PointAvail);

        var appPending = apps.Count(x => x.AppStatus == "1");
        var appConfirmed = apps.Count(x => x.AppStatus == "2");
        var roInProgress = ros.Count(x => x.StatusCode is "CRE" or "PRT" or "HRO" or "INGA" or "RPRD" or "CEND");
        var roFinished = ros.Count(x => x.StatusCode is "FNS" or "PAID");

        var platCount = cards.Count(c => string.Equals(c.CardType, "PLATINUM", StringComparison.OrdinalIgnoreCase));
        var goldCount = cards.Count(c => string.Equals(c.CardType, "GOLD", StringComparison.OrdinalIgnoreCase));
        var silvCount = cards.Count(c => !string.Equals(c.CardType, "PLATINUM", StringComparison.OrdinalIgnoreCase)
                                      && !string.Equals(c.CardType, "GOLD", StringComparison.OrdinalIgnoreCase));

        return Ok(new
        {
            kpis = new
            {
                appTotal = apps.Count,
                appPending,
                appConfirmed,
                regTotal = regs.Count,
                regPending = regs.Count(x => x.ReqMemberRegisterStatus == "PENDING"),
                regApproved = regs.Count(x => x.ReqMemberRegisterStatus is "APPROVE" or "FINISH"),
                regUnsynced = regs.Count(x => x.FlagIsSyncDMS != "1"),
                dealCount = deals.Count,
                roTotal = ros.Count,
                roInProgress,
                roFinished,
                roRevenue = Math.Round(totalRoRevenue, 0),
                cardCount = cards.Count,
                pointsAvailTotal = totalPointsAvail,
                programActiveCount = programs.Count(x => x.FlagActive == "1"),
                carModelCount = products.Count,
                newsCount = webNews + tabNews,
                txCount = txPoints.Count
            },
            opsVolumeSeries = new object[]
            {
                new { label = "Hẹn chờ XN", value = appPending, color = "#d97706" },
                new { label = "Hẹn đã XN", value = appConfirmed, color = "#002c5f" },
                new { label = "RO đang sửa", value = roInProgress, color = "#0284c7" },
                new { label = "RO giao xe", value = roFinished, color = "#059669" },
                new { label = "HĐ bán xe", value = deals.Count, color = "#38bdf8" },
                new { label = "ĐK Hội viên", value = regs.Count, color = "#6366f1" }
            },
            cardRankBreakdown = new object[]
            {
                new { label = "Bạch Kim (Platinum)", value = platCount, color = "#002c5f" },
                new { label = "Vàng (Gold)", value = goldCount, color = "#d97706" },
                new { label = "Bạc (Silver)", value = silvCount, color = "#64748b" }
            },
            pendingApps = apps.Where(x => x.AppStatus == "1").OrderByDescending(x => x.Id).Take(8).ToList(),
            pendingRegs = regs.Where(x => x.ReqMemberRegisterStatus == "PENDING" || x.FlagIsSyncDMS != "1")
                .OrderByDescending(x => x.Id).Take(8).ToList(),
            recentRos = ros.OrderByDescending(x => x.RoNumericId).Take(6).Select(r => new
            {
                r.ROID,
                r.RONo,
                r.CustomerName,
                r.PlateNo,
                r.ModelCode,
                r.DealerCode,
                r.StatusCode,
                StatusName = HtcMobileGuards.MapSerRoStatusName(r.StatusCode),
                r.ReminderMaintanceDate,
                Fee = Math.Round(HtcMobileGuards.CalcCustomerServiceFee(r), 0)
            }).ToList()
        });
    }

    /// <summary>
    /// Cung cấp danh mục dữ liệu chọn nhanh (Popup Picker) cho các form nghiệp vụ.
    /// </summary>
    /// <returns>Danh sách đại lý, dòng xe, khách hàng/xe, hạng thẻ, chương trình ưu đãi và CVDV.</returns>
    [HttpGet("pickers")]
    public async Task<IActionResult> GetPickers()
    {
        var products = await db.HtcWebProducts.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
        var versions = await db.HtcWebVersions.AsNoTracking().ToListAsync();
        var deals = await db.DlsDealCustomers.AsNoTracking().ToListAsync();
        var cards = await db.CrdCards.AsNoTracking().ToListAsync();
        var cardTypes = await db.MstCardTypes.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
        var programs = await db.MstPrograms.AsNoTracking().OrderBy(x => x.Id).ToListAsync();

        var dealers = new List<object>
        {
            new { DealerCode = "HTC.HN01", DealerName = "Hyundai Giải Phóng (Hà Nội)", ProvinceName = "Hà Nội", Phone = "024-3681-3968" },
            new { DealerCode = "HTC.HN02", DealerName = "Hyundai Cầu Giấy (Hà Nội)", ProvinceName = "Hà Nội", Phone = "024-3768-9999" },
            new { DealerCode = "HTC.HCM01", DealerName = "Hyundai Thành Công Đông Sài Gòn (TP.HCM)", ProvinceName = "TP. Hồ Chí Minh", Phone = "028-3740-6666" },
            new { DealerCode = "HTC.DN01", DealerName = "Hyundai Sông Hàn (Đà Nẵng)", ProvinceName = "Đà Nẵng", Phone = "0236-378-3888" },
            new { DealerCode = "HTC.HP01", DealerName = "Hyundai Hải Phòng", ProvinceName = "Hải Phòng", Phone = "0225-374-2666" }
        };

        var models = products.Select(p =>
        {
            var basePrice = versions.Where(v => v.CarId == p.Id).Select(v => v.Price).DefaultIfEmpty(0m).Min();
            return new
            {
                p.Id,
                p.ModelCode,
                ModelName = p.Name,
                p.CategoryName,
                p.Slogan,
                MinPrice = basePrice
            };
        }).ToList();

        var customerMap = BuildCustomerPickerMap(cards, deals);

        var cvdvs = new[]
        {
            new { CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HN01", Specialty = "Bảo dưỡng nhanh & Động cơ" },
            new { CVDVCode = "CVDV02", CVDVName = "Phạm Quốc Huy", DealerCode = "HTC.HCM01", Specialty = "Đồng sơn & Bảo hiểm" },
            new { CVDVCode = "CVDV03", CVDVName = "Nguyễn Hoàng Nam", DealerCode = "HTC.HN02", Specialty = "Điện - Hybrid & Chẩn đoán" }
        };

        return Ok(new
        {
            dealers,
            models,
            customers = customerMap.Values.ToList(),
            cardTypes,
            programs,
            cvdvs
        });
    }

    // ==================== 1. Dls_DealCustomer (Khách hàng mua xe) ====================

    /// <summary>Tìm kiếm danh sách hợp đồng khách hàng mua xe (<c>Dls_DealCustomer</c>).</summary>
    /// <param name="q">Từ khóa lọc theo số HĐ, tên khách hàng, biển số, VIN hoặc mã dòng xe.</param>
    [HttpGet("deals")]
    public async Task<IActionResult> ListDeals([FromQuery] string? q = null)
    {
        var items = await db.DlsDealCustomers.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            items = items.Where(x =>
                x.DealNo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (x.CustomerName != null && x.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.PlateNo != null && x.PlateNo.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.VIN != null && x.VIN.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.ModelCode != null && x.ModelCode.Contains(term, StringComparison.OrdinalIgnoreCase))).ToList();
        }
        return Ok(new { itemCount = items.Count, items });
    }

    /// <summary>Tạo mới hợp đồng khách hàng mua xe (<c>Dls_DealCustomer</c>).</summary>
    /// <param name="input">Thông tin hợp đồng mua xe cần lưu.</param>
    [HttpPost("deals")]
    public async Task<IActionResult> CreateDeal([FromBody] DlsDealCustomerEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.CustomerName) || string.IsNullOrWhiteSpace(input.ModelCode))
            return BadRequest(new { error = "Cần nhập Tên khách hàng và Model xe." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var count = await db.DlsDealCustomers.CountAsync() + 1;
        var entity = new DlsDealCustomerEntity
        {
            DealNo = string.IsNullOrWhiteSpace(input.DealNo) ? $"DL{DateTime.Now:yyyyMM}{count:D3}" : input.DealNo.Trim(),
            CustomerCode = string.IsNullOrWhiteSpace(input.CustomerCode) ? $"CUS{1000 + count}" : input.CustomerCode.Trim(),
            CustomerName = input.CustomerName.Trim(),
            CustomerMobile = input.CustomerMobile?.Trim(),
            DealDate = string.IsNullOrWhiteSpace(input.DealDate) ? DateTime.Now.ToString("yyyy-MM-dd") : input.DealDate.Trim(),
            CustomerIDCardNo = input.CustomerIDCardNo?.Trim(),
            CustomerGender = string.IsNullOrWhiteSpace(input.CustomerGender) ? "M" : input.CustomerGender.Trim(),
            CustomerAddress = input.CustomerAddress?.Trim(),
            PlateNo = input.PlateNo?.Trim(),
            VIN = input.VIN?.Trim(),
            TradeMarkCode = string.IsNullOrWhiteSpace(input.TradeMarkCode) ? "HYUNDAI" : input.TradeMarkCode.Trim(),
            ModelCode = input.ModelCode.Trim().ToUpperInvariant(),
            ModelName = string.IsNullOrWhiteSpace(input.ModelName) ? input.ModelCode.Trim() : input.ModelName.Trim(),
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            CreateDateTime = now,
            LogLUDateTime = now
        };
        db.DlsDealCustomers.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã tạo hợp đồng mua xe", item = entity });
    }

    /// <summary>Cập nhật hợp đồng khách hàng mua xe theo khóa chính <paramref name="id"/>.</summary>
    [HttpPut("deals/{id:int}")]
    public async Task<IActionResult> UpdateDeal(int id, [FromBody] DlsDealCustomerEntity? input)
    {
        var row = await db.DlsDealCustomers.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy hợp đồng #{id}" });
        if (input == null) return BadRequest(new { error = "Dữ liệu trống." });

        row.CustomerName = input.CustomerName?.Trim() ?? row.CustomerName;
        row.CustomerMobile = input.CustomerMobile?.Trim() ?? row.CustomerMobile;
        row.CustomerIDCardNo = input.CustomerIDCardNo?.Trim() ?? row.CustomerIDCardNo;
        row.CustomerAddress = input.CustomerAddress?.Trim() ?? row.CustomerAddress;
        row.PlateNo = input.PlateNo?.Trim() ?? row.PlateNo;
        row.VIN = input.VIN?.Trim() ?? row.VIN;
        row.ModelCode = input.ModelCode?.Trim() ?? row.ModelCode;
        row.ModelName = input.ModelName?.Trim() ?? row.ModelName;
        row.DealerCode = input.DealerCode?.Trim() ?? row.DealerCode;
        row.DealDate = input.DealDate?.Trim() ?? row.DealDate;
        row.LogLUDateTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật hợp đồng mua xe", item = row });
    }

    /// <summary>Xóa hợp đồng mua xe theo khóa chính <paramref name="id"/>.</summary>
    [HttpDelete("deals/{id:int}")]
    public async Task<IActionResult> DeleteDeal(int id)
    {
        var row = await db.DlsDealCustomers.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy hợp đồng #{id}" });
        db.DlsDealCustomers.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa hợp đồng mua xe", id });
    }

    // ==================== 2. Ser_RO (Lệnh sửa chữa & Nhắc bảo dưỡng) ====================

    /// <summary>Liệt kê lệnh sửa chữa (<c>Ser_RO</c>) kèm tên trạng thái tiếng Việt và phí khách hàng sau VAT.</summary>
    /// <param name="q">Từ khóa tìm theo số RO, ROID, tên khách hàng, biển số hoặc mã đại lý.</param>
    /// <param name="status">Mã trạng thái RO cần lọc (CRE/PRT/HRO/INGA/RPRD/CEND/FNS).</param>
    [HttpGet("repair-orders")]
    public async Task<IActionResult> ListRepairOrders([FromQuery] string? q = null, [FromQuery] string? status = null)
    {
        var query = db.SerRos.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            query = query.Where(x => x.StatusCode != null && x.StatusCode.ToUpper() == st);
        }
        var items = await query.OrderByDescending(x => x.RoNumericId).ToListAsync();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            items = items.Where(x =>
                x.RONo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || x.ROID.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (x.CustomerName != null && x.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.PlateNo != null && x.PlateNo.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.DealerCode != null && x.DealerCode.Contains(term, StringComparison.OrdinalIgnoreCase))).ToList();
        }
        var mapped = items.Select(MapRepairOrderSummary).ToList();
        return Ok(new { itemCount = mapped.Count, items = mapped });
    }

    /// <summary>Tiếp nhận lệnh sửa chữa mới (<c>Ser_RO</c>) với ngày nhắc bảo dưỡng tự động.</summary>
    [HttpPost("repair-orders")]
    public async Task<IActionResult> CreateRepairOrder([FromBody] SerRoEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.CustomerName) || string.IsNullOrWhiteSpace(input.PlateNo))
            return BadRequest(new { error = "Cần nhập Tên khách hàng và Biển số xe." });

        var maxNum = await db.SerRos.AnyAsync() ? await db.SerRos.MaxAsync(x => x.RoNumericId) : 1000;
        var nextNum = maxNum + 1;
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var dealer = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim();
        var status = HtcMobileGuards.AllowedSerRoStatuses.Contains(input.StatusCode ?? "") ? input.StatusCode! : "CRE";

        var entity = new SerRoEntity
        {
            RoNumericId = nextNum,
            ROID = nextNum.ToString(),
            RONo = string.IsNullOrWhiteSpace(input.RONo) ? $"RO-{dealer.Replace("HTC.", "")}-{DateTime.Now:yyMMdd}-{nextNum}" : input.RONo.Trim(),
            CustomerCode = string.IsNullOrWhiteSpace(input.CustomerCode) ? $"CUS{nextNum}" : input.CustomerCode.Trim(),
            CustomerName = input.CustomerName.Trim(),
            CustomerMobile = input.CustomerMobile?.Trim(),
            CustomerIDCardNo = input.CustomerIDCardNo?.Trim(),
            CustomerGender = string.IsNullOrWhiteSpace(input.CustomerGender) ? "M" : input.CustomerGender.Trim(),
            CustomerAddress = input.CustomerAddress?.Trim(),
            CarID = string.IsNullOrWhiteSpace(input.CarID) ? $"CAR{nextNum}" : input.CarID.Trim(),
            PlateNo = input.PlateNo.Trim(),
            VIN = input.VIN?.Trim(),
            TradeMarkCode = string.IsNullOrWhiteSpace(input.TradeMarkCode) ? "HYUNDAI" : input.TradeMarkCode.Trim(),
            ModelCode = input.ModelCode?.Trim() ?? "TUCSON",
            ModelName = input.ModelName?.Trim() ?? input.ModelCode?.Trim() ?? "Hyundai Tucson",
            DealerCode = dealer,
            ReminderMaintanceDate = string.IsNullOrWhiteSpace(input.ReminderMaintanceDate)
                ? DateTime.Now.AddMonths(6).ToString("yyyy-MM-dd") + " 00:00:00"
                : HtcMobileGuards.PadDTime(input.ReminderMaintanceDate),
            CheckInDateTime = string.IsNullOrWhiteSpace(input.CheckInDateTime) ? now : input.CheckInDateTime,
            ActualDeliveryDate = status == "FNS" ? now : input.ActualDeliveryDate,
            PlanedDeliveryDateTime = string.IsNullOrWhiteSpace(input.PlanedDeliveryDateTime) ? DateTime.Now.AddHours(3).ToString("yyyy-MM-dd HH:mm:ss") : input.PlanedDeliveryDateTime,
            StatusCode = status,
            FlagPause = "0",
            CusRequest = input.CusRequest?.Trim() ?? "Bảo dưỡng định kỳ",
            KM = input.KM?.Trim() ?? "10000",
            CreatorCode = string.IsNullOrWhiteSpace(input.CreatorCode) ? "CVDV01" : input.CreatorCode.Trim(),
            Creator = string.IsNullOrWhiteSpace(input.Creator) ? "Trần Minh Tuấn" : input.Creator.Trim(),
            IsReRepair = string.IsNullOrWhiteSpace(input.IsReRepair) ? "0" : input.IsReRepair.Trim(),
            ROType = HtcMobileGuards.AllowedUsedServiceRoTypes.Contains(input.ROType ?? "") ? input.ROType! : "BDD",
            ExpenseType = HtcMobileGuards.AllowedUsedServiceExpenseTypes.Contains(input.ExpenseType ?? "") ? input.ExpenseType! : "ROREPAIR",
            Price = input.Price > 0 ? input.Price : 1500000,
            Quantity = input.Quantity > 0 ? input.Quantity : 1,
            Factor = input.Factor > 0 ? input.Factor : 1,
            VAT = input.VAT >= 0 ? input.VAT : 10,
            InsurancePrice = input.InsurancePrice,
            CreateDateTime = now,
            LogLUDateTime = now,
            DeletionStatus = "0"
        };

        db.SerRos.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã tạo lệnh sửa chữa (Ser_RO)", item = entity });
    }

    /// <summary>Chuyển trạng thái workflow lệnh sửa chữa (<c>CRE → INGA → RPRD → CEND → FNS</c>).</summary>
    [HttpPut("repair-orders/{roid}/status")]
    public async Task<IActionResult> UpdateRepairOrderStatus(string roid, [FromBody] StatusUpdateDto? dto)
    {
        var row = await db.SerRos.FirstOrDefaultAsync(x => x.ROID == roid);
        if (row == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        var st = dto?.StatusCode?.Trim().ToUpperInvariant() ?? "";
        if (!HtcMobileGuards.AllowedSerRoStatuses.Contains(st))
            return BadRequest(new { error = $"Trạng thái {st} không hợp lệ." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        row.StatusCode = st;
        if (st is "FNS" or "PAID" && string.IsNullOrWhiteSpace(row.ActualDeliveryDate)) row.ActualDeliveryDate = now;
        row.LogLUDateTime = now;
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật trạng thái RO", row.ROID, row.StatusCode, StatusName = HtcMobileGuards.MapSerRoStatusName(row.StatusCode) });
    }

    /// <summary>Xóa lệnh sửa chữa theo <paramref name="roid"/>.</summary>
    [HttpDelete("repair-orders/{roid}")]
    public async Task<IActionResult> DeleteRepairOrder(string roid)
    {
        var row = await db.SerRos.FirstOrDefaultAsync(x => x.ROID == roid);
        if (row == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        db.SerRos.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa lệnh sửa chữa", roid });
    }

    // ==================== 3. Crd_Card (Thẻ hội viên) ====================

    /// <summary>Phát hành thẻ hội viên mới (<c>Crd_Card</c>).</summary>
    [HttpPost("cards")]
    public async Task<IActionResult> CreateCard([FromBody] CrdCardEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.CustomerName))
            return BadRequest(new { error = "Cần nhập Tên hội viên." });

        var count = await db.CrdCards.CountAsync() + 1;
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var cardType = string.IsNullOrWhiteSpace(input.CardType) ? "SILVER" : input.CardType.Trim().ToUpperInvariant();
        var cardTypeName = ResolveCardTypeName(cardType);

        var entity = new CrdCardEntity
        {
            MemberNo = string.IsNullOrWhiteSpace(input.MemberNo) ? $"MEM{DateTime.Now:yyyy}{count:D4}" : input.MemberNo.Trim(),
            CardNo = string.IsNullOrWhiteSpace(input.CardNo) ? $"HTC-{cardType[..Math.Min(4, cardType.Length)]}-{count:D4}" : input.CardNo.Trim(),
            CardType = cardType,
            CardTypeName = string.IsNullOrWhiteSpace(input.CardTypeName) ? cardTypeName : input.CardTypeName.Trim(),
            CardSourceCode = string.IsNullOrWhiteSpace(input.CardSourceCode) ? "HYUNDAIME" : input.CardSourceCode.Trim(),
            PointsInThePeriod = input.PointsInThePeriod,
            TotalAmountMember = input.TotalAmountMember,
            TotalSpentAmountMember = input.TotalSpentAmountMember,
            Balance = input.Balance > 0 ? input.Balance : input.TotalAmountMember - input.TotalSpentAmountMember,
            PointAvail = input.PointAvail > 0 ? input.PointAvail : input.PointsInThePeriod,
            PointTotal = input.PointTotal > 0 ? input.PointTotal : input.PointsInThePeriod,
            AmountChTotal = input.AmountChTotal,
            CustomerCode = string.IsNullOrWhiteSpace(input.CustomerCode) ? $"CUS{1000 + count}" : input.CustomerCode.Trim(),
            CustomerName = input.CustomerName.Trim(),
            CustomerIDCardNo = input.CustomerIDCardNo?.Trim(),
            CustomerGender = string.IsNullOrWhiteSpace(input.CustomerGender) ? "M" : input.CustomerGender.Trim(),
            DateOfBirth = input.DateOfBirth?.Trim(),
            CustomerMobile = input.CustomerMobile?.Trim(),
            CustomerAddress = input.CustomerAddress?.Trim(),
            ProvinceName = input.ProvinceName?.Trim() ?? "Hà Nội",
            DistrictName = input.DistrictName?.Trim(),
            PlateNo = input.PlateNo?.Trim(),
            VIN = input.VIN?.Trim(),
            TradeMarkCode = "HYUNDAI",
            ModelCode = input.ModelCode?.Trim() ?? "TUCSON",
            ModelName = input.ModelName?.Trim() ?? "Hyundai Tucson",
            EffDateStart = string.IsNullOrWhiteSpace(input.EffDateStart) ? DateTime.Now.ToString("yyyy-MM-dd") : input.EffDateStart.Trim(),
            EffDateEnd = string.IsNullOrWhiteSpace(input.EffDateEnd) ? DateTime.Now.AddYears(1).ToString("yyyy-MM-dd") : input.EffDateEnd.Trim(),
            CardStatus = "ACTIVE",
            MemberStatus = "ACTIVE",
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            CreateDateTime = now,
            LogLUDateTime = now,
            Remark = input.Remark?.Trim() ?? "Phát hành từ MiniMobile Portal",
            DeletionStatus = "0",
            RegistrationDate = DateTime.Now.ToString("yyyy-MM-dd"),
            PointPurchaseAddCar = input.PointPurchaseAddCar,
            PointBonus = input.PointBonus,
            QtyVisitAvail = input.QtyVisitAvail > 0 ? input.QtyVisitAvail : 1
        };
        db.CrdCards.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã phát hành thẻ hội viên", item = entity });
    }

    /// <summary>Cộng/điều chỉnh điểm thẻ hội viên và tự động ghi nhật ký giao dịch <c>Crd_CardTransaction</c>.</summary>
    [HttpPut("cards/{cardNo}/add-points")]
    public async Task<IActionResult> AddCardPoints(string cardNo, [FromBody] AddPointsDto? dto)
    {
        var cardUpper = cardNo.Trim().ToUpperInvariant();
        var card = await db.CrdCards.FirstOrDefaultAsync(x => x.CardNo.ToUpper() == cardUpper);
        if (card == null) return NotFound(new { error = $"Không tìm thấy thẻ {cardNo}" });
        var pts = dto?.Points ?? 0;
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        card.PointAvail += pts;
        card.PointTotal += Math.Max(0, pts);
        card.PointsInThePeriod += Math.Max(0, pts);
        card.LogLUDateTime = now;

        var txCount = await db.CrdCardTransactions.CountAsync() + 1;
        db.CrdCardTransactions.Add(new CrdCardTransactionEntity
        {
            AutoId = $"TX{DateTime.Now:yyyyMM}{txCount:D3}",
            RefCode = dto?.RefCode ?? $"OPS-{txCount:D4}",
            DealPointType = string.IsNullOrWhiteSpace(dto?.DealPointType) ? "SERVICE" : dto!.DealPointType!.Trim(),
            CardNo = card.CardNo,
            CardType = card.CardType,
            CardTypeName = card.CardTypeName,
            PointChTotal = pts,
            AmountChTotal = pts * 1000,
            CustomerCode = card.CustomerCode,
            CustomerName = card.CustomerName,
            PlateNo = card.PlateNo,
            VIN = card.VIN,
            TradeMarkCode = card.TradeMarkCode,
            ModelCode = card.ModelCode,
            ModelName = card.ModelName,
            CreateDateTime = now,
            LogLUDateTime = now,
            DeletionStatus = "0",
            DealerCode = card.DealerCode,
            MemberNo = card.MemberNo,
            AmountChAfter = card.Balance,
            PointChRankTotal = pts,
            PointExpiryDTime = DateTime.Now.AddYears(1).ToString("yyyy-MM-dd 23:59:59"),
            AmountRef = dto?.AmountRef ?? 0
        });
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật điểm thẻ hội viên", card });
    }

    /// <summary>Tiêu điểm / đổi điểm từ thẻ hội viên (<c>Crd_Card</c>) và ghi nhật ký giao dịch <c>Crd_CardTransaction</c>.</summary>
    [HttpPut("cards/{cardNo}/redeem-points")]
    public async Task<IActionResult> RedeemCardPoints(string cardNo, [FromBody] RedeemPointsDto? dto)
    {
        if (dto == null || dto.Points <= 0)
            return BadRequest(new { error = "Số điểm tiêu dùng phải lớn hơn 0." });

        var cardUpper = cardNo.Trim().ToUpperInvariant();
        var card = await db.CrdCards.FirstOrDefaultAsync(x => x.CardNo.ToUpper() == cardUpper);
        if (card == null) return NotFound(new { error = $"Không tìm thấy thẻ {cardNo}" });

        if (card.PointAvail < dto.Points)
            return BadRequest(new { error = $"Số điểm khả dụng ({card.PointAvail:N0}) không đủ để tiêu {dto.Points:N0} điểm." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var amountVal = dto.AmountValue > 0 ? dto.AmountValue : dto.Points * 1000.0;

        card.PointAvail -= dto.Points;
        card.PointsInThePeriod = Math.Max(0, card.PointsInThePeriod - dto.Points);
        card.TotalSpentAmountMember += amountVal;
        card.AmountChTotal = Math.Max(0, card.AmountChTotal - amountVal);
        card.LogLUDateTime = now;

        var member = await db.CrdMembers.FirstOrDefaultAsync(x => x.MemberNo == card.MemberNo);
        if (member != null)
        {
            member.PointAvail = card.PointAvail;
            member.LogLUDateTime = now;
        }

        var txCount = await db.CrdCardTransactions.CountAsync() + 1;
        var tx = new CrdCardTransactionEntity
        {
            AutoId = $"RD{DateTime.Now:yyyyMMddHHmm}{txCount:D3}",
            RefCode = string.IsNullOrWhiteSpace(dto.RefCode) ? $"REDEEM-{txCount:D4}" : dto.RefCode.Trim(),
            DealPointType = "REDEEM",
            CardNo = card.CardNo,
            CardType = card.CardType,
            CardTypeName = card.CardTypeName,
            PointChTotal = -dto.Points,
            AmountChTotal = -amountVal,
            CustomerCode = card.CustomerCode,
            CustomerName = card.CustomerName,
            PlateNo = card.PlateNo,
            VIN = card.VIN,
            TradeMarkCode = card.TradeMarkCode,
            ModelCode = card.ModelCode,
            ModelName = card.ModelName,
            CreateDateTime = now,
            LogLUDateTime = now,
            DeletionStatus = "0",
            DealerCode = string.IsNullOrWhiteSpace(dto.DealerCode) ? card.DealerCode : dto.DealerCode.Trim(),
            MemberNo = card.MemberNo,
            AmountChAfter = card.Balance,
            PointChRankTotal = 0,
            PointExpiryDTime = card.EffDateEnd,
            AmountRef = amountVal,
            DiscountAmount = amountVal
        };
        db.CrdCardTransactions.Add(tx);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã tiêu {dto.Points:N0} điểm trên thẻ {card.CardNo}", card, transaction = tx });
    }

    /// <summary>Ghi nhận hội viên sử dụng chương trình ưu đãi (<c>Crd_CardTransaction</c>).</summary>
    [HttpPost("benefits/use")]
    public async Task<IActionResult> UseBenefit([FromBody] UseBenefitDto? dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.CardNo) || string.IsNullOrWhiteSpace(dto.ProgramCode))
            return BadRequest(new { error = "Cần chọn Số thẻ và Mã chương trình ưu đãi." });

        var qty = dto.QtyUsed > 0 ? dto.QtyUsed : 1;
        var cardUpper = dto.CardNo.Trim().ToUpperInvariant();
        var progUpper = dto.ProgramCode.Trim().ToUpperInvariant();

        var card = await db.CrdCards.FirstOrDefaultAsync(x => x.CardNo.ToUpper() == cardUpper);
        if (card == null) return NotFound(new { error = $"Không tìm thấy thẻ {dto.CardNo}" });

        var prog = await db.MstPrograms.FirstOrDefaultAsync(x => x.ProgramCode.ToUpper() == progUpper);
        if (prog == null) return NotFound(new { error = $"Không tìm thấy chương trình {dto.ProgramCode}" });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var txCount = await db.CrdCardTransactions.CountAsync() + 1;
        var tx = new CrdCardTransactionEntity
        {
            AutoId = $"UB{DateTime.Now:yyyyMMddHHmm}{txCount:D3}",
            RefCode = string.IsNullOrWhiteSpace(dto.RefNo) ? $"PRM-{txCount:D4}" : dto.RefNo.Trim(),
            DealPointType = "PRPROGRAM",
            CardNo = card.CardNo,
            CardType = card.CardType,
            CardTypeName = card.CardTypeName,
            PointChTotal = 0,
            AmountChTotal = 0,
            CustomerCode = card.CustomerCode,
            CustomerName = card.CustomerName,
            PlateNo = card.PlateNo,
            VIN = card.VIN,
            TradeMarkCode = card.TradeMarkCode,
            ModelCode = card.ModelCode,
            ModelName = card.ModelName,
            CreateDateTime = now,
            LogLUDateTime = now,
            DeletionStatus = "0",
            DealerCode = string.IsNullOrWhiteSpace(dto.DealerCode) ? card.DealerCode : dto.DealerCode.Trim(),
            MemberNo = card.MemberNo,
            PrProgramCode = prog.ProgramCode,
            PrProgramName = prog.ProgramName,
            Qty = prog.Qty > 0 ? prog.Qty : qty,
            QtyPrUsed = qty,
            QtyBenefitUsed = qty,
            UsePrmDTime = now
        };
        db.CrdCardTransactions.Add(tx);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã ghi nhận sử dụng ưu đãi {prog.ProgramName}", transaction = tx });
    }

    /// <summary>Xóa thẻ hội viên theo số thẻ <paramref name="cardNo"/>.</summary>
    [HttpDelete("cards/{cardNo}")]
    public async Task<IActionResult> DeleteCard(string cardNo)
    {
        var cardUpper = cardNo.Trim().ToUpperInvariant();
        var card = await db.CrdCards.FirstOrDefaultAsync(x => x.CardNo.ToUpper() == cardUpper);
        if (card == null) return NotFound(new { error = $"Không tìm thấy thẻ {cardNo}" });
        db.CrdCards.Remove(card);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa thẻ hội viên", cardNo = card.CardNo });
    }

    // ==================== 4. Mst_Program (Chương trình ưu đãi) ====================

    /// <summary>Tạo chương trình ưu đãi hội viên mới (<c>Mst_Program</c>).</summary>
    [HttpPost("programs")]
    public async Task<IActionResult> CreateProgram([FromBody] MstProgramEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.ProgramCode) || string.IsNullOrWhiteSpace(input.ProgramName))
            return BadRequest(new { error = "Cần nhập Mã và Tên chương trình." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var entity = new MstProgramEntity
        {
            ProgramCode = input.ProgramCode.Trim().ToUpperInvariant(),
            ProgramName = input.ProgramName.Trim(),
            ProgramDesc = input.ProgramDesc?.Trim(),
            DealPointType = string.IsNullOrWhiteSpace(input.DealPointType) ? "SERVICE" : input.DealPointType.Trim(),
            CardType = string.IsNullOrWhiteSpace(input.CardType) ? "PLATINUM" : input.CardType.Trim(),
            ProgramType = string.IsNullOrWhiteSpace(input.ProgramType) ? "SERVICE" : input.ProgramType.Trim(),
            Qty = input.Qty,
            Point = input.Point,
            AmountUnit = input.AmountUnit > 0 ? input.AmountUnit : 1000,
            EffDateStart = string.IsNullOrWhiteSpace(input.EffDateStart) ? DateTime.Now.ToString("yyyy-MM-dd") : input.EffDateStart.Trim(),
            EffDateEnd = string.IsNullOrWhiteSpace(input.EffDateEnd) ? "2027-12-31" : input.EffDateEnd.Trim(),
            FlagActive = "1",
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            DeletionStatus = "0",
            CreateDateTime = now,
            LogLUDateTime = now,
            PointRatio = input.PointRatio,
            DiscountRate = input.DiscountRate,
            Unit = input.Unit?.Trim() ?? "",
            VoucherExpireDays = input.VoucherExpireDays,
            ModelCode = string.IsNullOrWhiteSpace(input.ModelCode) ? "ALL" : input.ModelCode.Trim()
        };
        db.MstPrograms.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã tạo chương trình ưu đãi", item = entity });
    }

    /// <summary>Xóa chương trình ưu đãi theo mã <paramref name="programCode"/>.</summary>
    [HttpDelete("programs/{programCode}")]
    public async Task<IActionResult> DeleteProgram(string programCode)
    {
        var codeUpper = programCode.Trim().ToUpperInvariant();
        var row = await db.MstPrograms.FirstOrDefaultAsync(x => x.ProgramCode.ToUpper() == codeUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy chương trình {programCode}" });
        db.MstPrograms.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa chương trình ưu đãi", programCode = row.ProgramCode });
    }

    // ==================== 5. HTCWeb_News (Tin tức Website HTC) ====================

    /// <summary>Đăng bài viết tin tức Website HTC mới (<c>HTCWeb_News</c>).</summary>
    [HttpPost("news")]
    public async Task<IActionResult> CreateNews([FromBody] HtcWebNewsEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.Title))
            return BadRequest(new { error = "Cần nhập Tiêu đề bài viết." });
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var entity = new HtcWebNewsEntity
        {
            Title = input.Title.Trim(),
            Description = input.Description?.Trim(),
            TypeId = input.TypeId > 0 ? input.TypeId : 1,
            Type = string.IsNullOrWhiteSpace(input.Type) ? "Tin sản phẩm" : input.Type.Trim(),
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC" : input.DealerCode.Trim(),
            DealerName = string.IsNullOrWhiteSpace(input.DealerName) ? "Hyundai Thành Công" : input.DealerName.Trim(),
            Content = string.IsNullOrWhiteSpace(input.Content) ? $"<p>{input.Description}</p>" : input.Content,
            Image = string.IsNullOrWhiteSpace(input.Image) ? "/images/news/default.jpg" : input.Image.Trim(),
            DeletionStatus = 0,
            FlagActive = 1,
            CreateDateTime = now,
            LogLUDateTime = now,
            PublishDateTime = now
        };
        db.HtcWebNews.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã đăng bài viết Website HTC", item = entity });
    }

    /// <summary>Xóa bài viết Website HTC theo <paramref name="id"/>.</summary>
    [HttpDelete("news/{id:int}")]
    public async Task<IActionResult> DeleteNews(int id)
    {
        var row = await db.HtcWebNews.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy bài viết #{id}" });
        db.HtcWebNews.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa bài viết", id });
    }

    // ==================== 6. Ser_WarrantyClaim (Bảo hành & Bảo hiểm xưởng) ====================

    /// <summary>Liệt kê hồ sơ bảo hành / bảo hiểm thực từ CSDL (<c>Ser_WarrantyClaim</c>).</summary>
    [HttpGet("warranty-claims")]
    public async Task<IActionResult> ListWarrantyClaims([FromQuery] string? q = null, [FromQuery] string? status = null)
    {
        var items = await db.SerWarrantyClaims.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            items = items.Where(x => string.Equals(x.Status, st, StringComparison.OrdinalIgnoreCase)).ToList();
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            items = items.Where(x =>
                x.ClaimNo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || x.RONo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (x.CustomerName != null && x.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.PlateNo != null && x.PlateNo.Contains(term, StringComparison.OrdinalIgnoreCase))).ToList();
        }
        return Ok(new { itemCount = items.Count, items });
    }

    /// <summary>Tạo mới hồ sơ bảo hành hoặc bồi thường bảo hiểm (<c>Ser_WarrantyClaim</c>).</summary>
    [HttpPost("warranty-claims")]
    public async Task<IActionResult> CreateWarrantyClaim([FromBody] SerWarrantyClaimEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.RONo) || string.IsNullOrWhiteSpace(input.IssueDescription))
            return BadRequest(new { error = "Cần nhập Số lệnh RO và Mô tả hạng mục bảo hành/bảo hiểm." });

        var ro = await db.SerRos.AsNoTracking()
            .FirstOrDefaultAsync(x => x.ROID == input.ROID || x.RONo == input.RONo);
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var seq = await db.SerWarrantyClaims.CountAsync() + 1;
        var entity = new SerWarrantyClaimEntity
        {
            ClaimNo = string.IsNullOrWhiteSpace(input.ClaimNo) ? $"BH-{DateTime.Now:yyyy}-{seq:D4}" : input.ClaimNo.Trim(),
            ROID = ro?.ROID ?? input.ROID?.Trim() ?? "",
            RONo = ro?.RONo ?? input.RONo.Trim(),
            ClaimType = string.Equals(input.ClaimType, "INSURANCE", StringComparison.OrdinalIgnoreCase) ? "INSURANCE" : "WARRANTY",
            CustomerName = string.IsNullOrWhiteSpace(input.CustomerName) ? ro?.CustomerName : input.CustomerName.Trim(),
            CustomerMobile = string.IsNullOrWhiteSpace(input.CustomerMobile) ? ro?.CustomerMobile : input.CustomerMobile.Trim(),
            PlateNo = string.IsNullOrWhiteSpace(input.PlateNo) ? ro?.PlateNo : input.PlateNo.Trim(),
            VIN = string.IsNullOrWhiteSpace(input.VIN) ? ro?.VIN : input.VIN.Trim(),
            ModelCode = string.IsNullOrWhiteSpace(input.ModelCode) ? ro?.ModelCode : input.ModelCode.Trim(),
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? (ro?.DealerCode ?? "HTC.HN01") : input.DealerCode.Trim(),
            IssueDescription = input.IssueDescription.Trim(),
            ClaimAmount = input.ClaimAmount > 0 ? input.ClaimAmount : (ro?.Price ?? 0),
            ApprovedAmount = input.ApprovedAmount,
            Status = "PENDING",
            CreateDateTime = now,
            LogLUDateTime = now
        };
        db.SerWarrantyClaims.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã tạo hồ sơ {entity.ClaimNo}", item = entity });
    }

    /// <summary>Cập nhật trạng thái thẩm định/quyết toán hồ sơ bảo hành (<c>Ser_WarrantyClaim</c>).</summary>
    [HttpPut("warranty-claims/{id:int}/status")]
    public async Task<IActionResult> UpdateWarrantyClaimStatus(int id, [FromBody] WarrantyStatusDto? dto)
    {
        var row = await db.SerWarrantyClaims.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy hồ sơ #{id}" });
        var st = dto?.Status?.Trim().ToUpperInvariant() ?? "";
        if (st is not ("PENDING" or "APPROVED" or "SETTLED" or "REJECTED"))
            return BadRequest(new { error = $"Trạng thái {st} không hợp lệ." });

        row.Status = st;
        if (dto?.ApprovedAmount is > 0) row.ApprovedAmount = dto.ApprovedAmount.Value;
        else if (st is "APPROVED" or "SETTLED" && row.ApprovedAmount <= 0) row.ApprovedAmount = row.ClaimAmount;
        row.LogLUDateTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã cập nhật hồ sơ {row.ClaimNo} → {st}", item = row });
    }

    /// <summary>Xóa hồ sơ bảo hành / bảo hiểm theo <paramref name="id"/>.</summary>
    [HttpDelete("warranty-claims/{id:int}")]
    public async Task<IActionResult> DeleteWarrantyClaim(int id)
    {
        var row = await db.SerWarrantyClaims.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy hồ sơ #{id}" });
        db.SerWarrantyClaims.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa hồ sơ bảo hành/bảo hiểm", id });
    }

    // ==================== 7. Ser_CsatReview (Đánh giá chất lượng dịch vụ CSAT) ====================

    /// <summary>Liệt kê đánh giá CSAT thực từ CSDL (<c>Ser_CsatReview</c>).</summary>
    [HttpGet("csat-reviews")]
    public async Task<IActionResult> ListCsatReviews([FromQuery] string? q = null)
    {
        var items = await db.SerCsatReviews.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            items = items.Where(x =>
                x.ReviewNo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || x.RONo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (x.CustomerName != null && x.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.PlateNo != null && x.PlateNo.Contains(term, StringComparison.OrdinalIgnoreCase))).ToList();
        }
        return Ok(new { itemCount = items.Count, items });
    }

    /// <summary>Ghi nhận đánh giá chất lượng dịch vụ CSAT mới (<c>Ser_CsatReview</c>).</summary>
    [HttpPost("csat-reviews")]
    public async Task<IActionResult> CreateCsatReview([FromBody] SerCsatReviewEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.RONo))
            return BadRequest(new { error = "Cần chọn Số lệnh sửa chữa (RO) để ghi nhận đánh giá." });
        if (input.Rating < 1.0 || input.Rating > 5.0)
            return BadRequest(new { error = "Điểm hài lòng phải nằm trong khoảng 1.0 đến 5.0." });

        var ro = await db.SerRos.AsNoTracking()
            .FirstOrDefaultAsync(x => x.ROID == input.ROID || x.RONo == input.RONo);
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var seq = await db.SerCsatReviews.CountAsync() + 1;
        var entity = new SerCsatReviewEntity
        {
            ReviewNo = string.IsNullOrWhiteSpace(input.ReviewNo) ? $"CSAT-{DateTime.Now:yyyy}-{seq:D4}" : input.ReviewNo.Trim(),
            ROID = ro?.ROID ?? input.ROID?.Trim() ?? "",
            RONo = ro?.RONo ?? input.RONo.Trim(),
            CustomerName = string.IsNullOrWhiteSpace(input.CustomerName) ? ro?.CustomerName : input.CustomerName.Trim(),
            CustomerMobile = string.IsNullOrWhiteSpace(input.CustomerMobile) ? ro?.CustomerMobile : input.CustomerMobile.Trim(),
            PlateNo = string.IsNullOrWhiteSpace(input.PlateNo) ? ro?.PlateNo : input.PlateNo.Trim(),
            ModelName = string.IsNullOrWhiteSpace(input.ModelName) ? ro?.ModelName : input.ModelName.Trim(),
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? (ro?.DealerCode ?? "HTC.HN01") : input.DealerCode.Trim(),
            AdvisorName = string.IsNullOrWhiteSpace(input.AdvisorName) ? (ro?.Creator ?? "Trần Minh Tuấn") : input.AdvisorName.Trim(),
            Rating = Math.Round(input.Rating, 1),
            ServiceSpeed = string.IsNullOrWhiteSpace(input.ServiceSpeed) ? "Đúng hẹn" : input.ServiceSpeed.Trim(),
            AdvisorScore = string.IsNullOrWhiteSpace(input.AdvisorScore) ? "Tận tâm · Chuyên nghiệp" : input.AdvisorScore.Trim(),
            FeedbackNote = input.FeedbackNote?.Trim(),
            CreateDateTime = now,
            LogLUDateTime = now
        };
        db.SerCsatReviews.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã ghi nhận đánh giá {entity.ReviewNo}", item = entity });
    }

    /// <summary>Xóa phiếu đánh giá CSAT theo <paramref name="id"/>.</summary>
    [HttpDelete("csat-reviews/{id:int}")]
    public async Task<IActionResult> DeleteCsatReview(int id)
    {
        var row = await db.SerCsatReviews.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy đánh giá #{id}" });
        db.SerCsatReviews.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa đánh giá CSAT", id });
    }

    // ==================== Private SOLID Projection Helpers ====================

    private static object MapRepairOrderSummary(SerRoEntity r) => new
    {
        r.Id,
        r.RoNumericId,
        r.ROID,
        r.RONo,
        r.CustomerCode,
        r.CustomerName,
        r.CustomerMobile,
        r.PlateNo,
        r.VIN,
        r.TradeMarkCode,
        r.ModelCode,
        r.ModelName,
        r.DealerCode,
        r.ReminderMaintanceDate,
        r.CheckInDateTime,
        r.ActualDeliveryDate,
        r.PlanedDeliveryDateTime,
        r.StatusCode,
        StatusName = HtcMobileGuards.MapSerRoStatusName(r.StatusCode),
        r.CusRequest,
        r.KM,
        r.CreatorCode,
        r.Creator,
        r.IsReRepair,
        r.ROType,
        r.ExpenseType,
        r.Price,
        r.Quantity,
        r.Factor,
        r.VAT,
        r.InsurancePrice,
        CustomerFee = Math.Round(HtcMobileGuards.CalcCustomerServiceFee(r), 0),
        r.CreateDateTime,
        r.LogLUDateTime
    };

    private static string ResolveCardTypeName(string cardType) => cardType switch
    {
        "PLATINUM" => "Hạng Bạch Kim",
        "GOLD" => "Hạng Vàng",
        _ => "Hạng Bạc"
    };

    private static Dictionary<string, object> BuildCustomerPickerMap(
        IEnumerable<CrdCardEntity> cards,
        IEnumerable<DlsDealCustomerEntity> deals)
    {
        var map = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);
        foreach (var c in cards)
        {
            var key = $"{c.CustomerCode}|{c.PlateNo}";
            if (!map.ContainsKey(key))
            {
                map[key] = new
                {
                    c.CustomerCode, c.CustomerName, c.CustomerMobile, c.CustomerIDCardNo,
                    c.CustomerAddress, c.CustomerGender, c.PlateNo, c.VIN,
                    c.TradeMarkCode, c.ModelCode, c.ModelName, c.DealerCode,
                    c.MemberNo, c.CardNo, c.CardType
                };
            }
        }
        foreach (var d in deals)
        {
            var key = $"{d.CustomerCode}|{d.PlateNo}";
            if (!map.ContainsKey(key))
            {
                map[key] = new
                {
                    d.CustomerCode, d.CustomerName, d.CustomerMobile, d.CustomerIDCardNo,
                    d.CustomerAddress, d.CustomerGender, d.PlateNo, d.VIN,
                    d.TradeMarkCode, d.ModelCode, d.ModelName, d.DealerCode,
                    MemberNo = (string?)null, CardNo = (string?)null, CardType = (string?)null
                };
            }
        }
        return map;
    }
}

/// <summary>DTO cập nhật trạng thái lệnh sửa chữa (<c>Ser_RO</c>).</summary>
/// <param name="StatusCode">Mã trạng thái mới (CRE, PRT, HRO, INGA, RPRD, CEND, FNS, PAID).</param>
public record StatusUpdateDto(string? StatusCode);

/// <summary>DTO cộng/trừ điểm thẻ hội viên (<c>Crd_Card</c>).</summary>
/// <param name="Points">Số điểm điều chỉnh.</param>
/// <param name="RefCode">Mã chứng từ tham chiếu.</param>
/// <param name="DealPointType">Loại giao dịch điểm (SERVICE, PRPROGRAM, BIRTHDAY...).</param>
/// <param name="AmountRef">Giá trị hóa đơn tham chiếu (VNĐ).</param>
public record AddPointsDto(long Points, string? RefCode, string? DealPointType, double AmountRef);

/// <summary>DTO tiêu điểm từ thẻ hội viên (<c>Crd_Card</c>).</summary>
public record RedeemPointsDto(long Points, string? RefCode, string? DealerCode, double AmountValue);

/// <summary>DTO ghi nhận sử dụng chương trình ưu đãi (<c>Crd_CardTransaction</c>).</summary>
public record UseBenefitDto(string? CardNo, string? ProgramCode, long QtyUsed, string? RefNo, string? DealerCode);

/// <summary>DTO cập nhật trạng thái hồ sơ bảo hành / bảo hiểm (<c>Ser_WarrantyClaim</c>).</summary>
public record WarrantyStatusDto(string? Status, double? ApprovedAmount);
