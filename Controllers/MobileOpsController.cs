using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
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
[Authorize]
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
        var garageCount = await db.CustomerVehicles.AsNoTracking().CountAsync();
        var recallCount = await db.CustomerVehicles.AsNoTracking().CountAsync(x => x.RecallFlag);
        var campaigns = await db.PushCampaigns.AsNoTracking().ToListAsync();

        ros = ros.Where(r => r.DeletionStatus != "1").ToList(); // lệnh đã hủy không tính vào doanh thu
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
                regUnsynced = regs.Count(x => x.FlagIsSyncDMS != "1" && x.ReqMemberRegisterStatus is not ("CANCEL" or "REJECT")),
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
                txCount = txPoints.Count,
                garageCount,
                recallCount,
                campaignCount = campaigns.Count,
                campaignBooked = campaigns.Sum(c => c.BookedCount)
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
            pendingRegs = regs.Where(x => x.ReqMemberRegisterStatus is not ("CANCEL" or "REJECT") && (x.ReqMemberRegisterStatus == "PENDING" || x.FlagIsSyncDMS != "1"))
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
        var dbDealers = await db.MstDealers.AsNoTracking().Where(x => x.FlagActive == "1").OrderBy(x => x.DealerCode).ToListAsync();
        var dbAdvisors = await db.MstServiceAdvisors.AsNoTracking().Where(x => x.FlagActive == "1").OrderBy(x => x.AdvisorCode).ToListAsync();

        var dealers = dbDealers.Select(d => new
        {
            d.DealerCode, d.DealerName, d.ProvinceName, d.Phone, d.ServiceBaysCount
        }).ToList();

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

        var cvdvs = dbAdvisors.Select(a => new
        {
            CVDVCode = a.AdvisorCode,
            CVDVName = a.FullName,
            a.DealerCode,
            a.Specialty,
            a.CertificationLevel
        }).ToList();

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

    private static readonly string[] AllowedGatewayPrefixes =
    [
        "/api/AppointmentService/",
        "/api/Membership/",
        "/api/HTCReport/",
        "/api/HtcHmobile/"
    ];

    /// <summary>Cổng chuyển tiếp nội bộ an toàn cho SPA mà không lộ thông tin xác thực gateway phía client.</summary>
    [HttpPost("gw-proxy")]
    public async Task<IActionResult> GatewayProxy([FromBody] GatewayProxyDto? req)
    {
        if (req == null || string.IsNullOrWhiteSpace(req.Path))
            return BadRequest(new { error = "Cần đường dẫn Gateway API hợp lệ." });

        var path = req.Path.Trim();
        if (!AllowedGatewayPrefixes.Any(p => path.StartsWith(p, StringComparison.OrdinalIgnoreCase)))
            return BadRequest(new { error = "Đường dẫn không nằm trong danh sách Gateway cho phép." });

        JsonObject obj;
        try
        {
            obj = req.Payload.HasValue && req.Payload.Value.ValueKind == JsonValueKind.Object
                ? (JsonNode.Parse(req.Payload.Value.GetRawText()) as JsonObject ?? new JsonObject())
                : new JsonObject();
        }
        catch
        {
            obj = new JsonObject();
        }

        if (!obj.ContainsKey("GwUserCode") || string.IsNullOrWhiteSpace(obj["GwUserCode"]?.ToString()))
            obj["GwUserCode"] = HtcMobileGuards.DefaultGwUserCode;
        if (!obj.ContainsKey("GwPassword") || string.IsNullOrWhiteSpace(obj["GwPassword"]?.ToString()))
            obj["GwPassword"] = HtcMobileGuards.DefaultGwPassword;

        var port = HttpContext?.Connection.LocalPort > 0
            ? HttpContext.Connection.LocalPort
            : int.TryParse(Environment.GetEnvironmentVariable("PORT"), out var p) ? p : 8080;
        var baseUrl = $"http://127.0.0.1:{port}";

        var factory = HttpContext?.RequestServices.GetService<IHttpClientFactory>();
        using var client = factory?.CreateClient() ?? new HttpClient();
        using var forwardReq = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}{path}")
        {
            Content = new StringContent(obj.ToJsonString(), Encoding.UTF8, "application/json")
        };

        var authHeader = Request?.Headers.Authorization.ToString();
        if (!string.IsNullOrWhiteSpace(authHeader))
            forwardReq.Headers.TryAddWithoutValidation("Authorization", authHeader);

        if (Request?.Cookies.TryGetValue("vc_access_token", out var accessToken) == true
            && !string.IsNullOrWhiteSpace(accessToken))
        {
            forwardReq.Headers.TryAddWithoutValidation("Cookie", $"vc_access_token={accessToken}");
            if (string.IsNullOrWhiteSpace(authHeader))
                forwardReq.Headers.TryAddWithoutValidation("Authorization", $"Bearer {accessToken}");
        }

        using var resp = await client.SendAsync(forwardReq, HttpContext?.RequestAborted ?? CancellationToken.None);
        var respBody = await resp.Content.ReadAsStringAsync();
        return new ContentResult
        {
            StatusCode = (int)resp.StatusCode,
            Content = respBody,
            ContentType = resp.Content.Headers.ContentType?.ToString() ?? "application/json; charset=utf-8"
        };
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
        var count = await db.DlsDealCustomers.AsNoTracking().CountAsync() + 1;
        var entity = new DlsDealCustomerEntity
        {
            DealNo = string.IsNullOrWhiteSpace(input.DealNo)
                ? await MobileRules.FreeNoAsync(db.DlsDealCustomers.Select(x => x.DealNo), n => $"DL{DateTime.Now:yyyyMM}{n:D3}", count)
                : input.DealNo.Trim(),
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
        var items = await query.AsNoTracking().OrderByDescending(x => x.RoNumericId).ToListAsync();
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
        var status = string.IsNullOrWhiteSpace(input.StatusCode) ? "CRE" : input.StatusCode.Trim().ToUpperInvariant();
        if (status is not ("CRE" or "PRT" or "HRO"))
            return BadRequest(new { error = "Lệnh mới phải bắt đầu ở bước tiếp nhận, không tạo thẳng ở trạng thái đã sửa hoặc đã thanh toán." });
        if (input.Price < 0) return BadRequest(new { error = "Đơn giá không được âm." });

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
            ActualDeliveryDate = input.ActualDeliveryDate,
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
            Price = input.Price,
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

    /// <summary>Chuyển đổi nguyên tử từ Lịch hẹn (<c>Ser_App</c>) sang Lệnh sửa chữa (<c>Ser_RO</c>), khóa chống chuyển đổi trùng.</summary>
    [HttpPost("appointments/{appNo}/convert-ro")]
    public async Task<IActionResult> ConvertAppointmentToRo(string appNo)
    {
        if (string.IsNullOrWhiteSpace(appNo))
            return BadRequest(new { error = "AppNo không hợp lệ." });

        var upper = appNo.Trim().ToUpperInvariant();
        var app = await db.SerApps.FirstOrDefaultAsync(x => x.AppNo.ToUpper() == upper);
        if (app == null) return NotFound(new { error = $"Không tìm thấy lịch hẹn {appNo}." });
        if (app.AppStatus == "0")
            return BadRequest(new { error = $"Lịch hẹn {app.AppNo} đã hủy, không thể tiếp nhận xưởng." });
        if (app.AppStatus == "3" || !string.IsNullOrWhiteSpace(app.ConvertedRONo))
            return BadRequest(new { error = $"Lịch hẹn {app.AppNo} đã được chuyển sang lệnh RO {app.ConvertedRONo}." });

        var maxNum = await db.SerRos.AnyAsync() ? await db.SerRos.MaxAsync(x => x.RoNumericId) : 1000;
        var nextNum = maxNum + 1;
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var dealer = string.IsNullOrWhiteSpace(app.DealerCode) ? "HTC.HN01" : app.DealerCode.Trim();
        var roNo = $"RO-{dealer.Replace("HTC.", "")}-{DateTime.Now:yyMMdd}-{nextNum}";

        // Tự động kiểm tra chiến dịch triệu hồi kỹ thuật cho dòng xe
        var recall = !string.IsNullOrWhiteSpace(app.ModelCode)
            ? await db.MstRecallCampaigns.AsNoTracking().FirstOrDefaultAsync(r => r.FlagActive == "1" && r.ModelCode == app.ModelCode)
            : null;
        var reqText = string.IsNullOrWhiteSpace(app.CusRequest) ? "Bảo dưỡng định kỳ theo lịch hẹn" : app.CusRequest.Trim();
        if (recall != null && !reqText.Contains(recall.CampaignCode, StringComparison.OrdinalIgnoreCase))
            reqText = $"{reqText} | [Triệu hồi {recall.CampaignCode}: {recall.Title}]";

        // Số km lấy từ hồ sơ xe; chưa có thì để trống cho cố vấn nhập, không ghi số bịa.
        var garage = await db.CustomerVehicles.AsNoTracking().FirstOrDefaultAsync(v =>
            (app.VIN != null && app.VIN != "" && v.VIN == app.VIN) || (app.PlateNo != null && app.PlateNo != "" && v.PlateNo == app.PlateNo));

        var ro = new SerRoEntity
        {
            RoNumericId = nextNum,
            ROID = nextNum.ToString(),
            RONo = roNo,
            AppNo = app.AppNo,
            CustomerCode = string.IsNullOrWhiteSpace(app.CustomerCode) ? $"CUS{nextNum}" : app.CustomerCode,
            CustomerName = app.CustomerName,
            CustomerMobile = app.CustomerMobile,
            CustomerIDCardNo = app.CustomerIDCardNo,
            CustomerAddress = app.CustomerAddress,
            CarID = $"CAR{nextNum}",
            PlateNo = app.PlateNo,
            VIN = app.VIN,
            TradeMarkCode = string.IsNullOrWhiteSpace(app.TradeMarkCode) ? "HYUNDAI" : app.TradeMarkCode,
            ModelCode = string.IsNullOrWhiteSpace(app.ModelCode) ? "TUCSON" : app.ModelCode,
            ModelName = string.IsNullOrWhiteSpace(app.ModelName) ? app.ModelCode : app.ModelName,
            DealerCode = dealer,
            ReminderMaintanceDate = DateTime.Now.AddMonths(6).ToString("yyyy-MM-dd") + " 00:00:00",
            CheckInDateTime = now,
            PlanedDeliveryDateTime = DateTime.Now.AddHours(3).ToString("yyyy-MM-dd HH:mm:ss"),
            StatusCode = "CRE",
            ProgressPct = 20,
            FlagPause = "0",
            CusRequest = reqText,
            KM = garage?.OdometerKm.ToString(),
            CreatorCode = string.IsNullOrWhiteSpace(app.CVDVCode) ? "CVDV01" : app.CVDVCode,
            Creator = string.IsNullOrWhiteSpace(app.CVDVName) ? "Trần Minh Tuấn" : app.CVDVName,
            IsReRepair = "0",
            ROType = "BDD",
            ExpenseType = "ROREPAIR",
            Price = 0, // chưa có hạng mục; tiền cộng dần khi thêm công và phụ tùng
            Quantity = 1,
            Factor = 1,
            VAT = 10,
            CreateDateTime = now,
            LogLUDateTime = now,
            DeletionStatus = "0"
        };

        app.AppStatus = "3";
        app.ConvertedRONo = roNo;
        app.CheckedInAt = now;
        app.LogLUDTime = now;

        db.SerRos.Add(ro);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã tiếp nhận xe & chuyển lịch hẹn {app.AppNo} → RO {roNo}", appointment = app, item = MapRepairOrderSummary(ro), recallAlert = recall?.Title });
    }

    /// <summary>Chuyển tiếp quy trình RO chặt chẽ (CRE → INGA → RPRD → CEND → FNS → PAID) + Tự động tích điểm Loyalty &amp; cập nhật Garage.</summary>
    [HttpPut("repair-orders/{roid}/advance")]
    public async Task<IActionResult> AdvanceRepairOrder(string roid, [FromBody] StatusUpdateDto? dto = null)
    {
        var row = await db.SerRos.FirstOrDefaultAsync(x => x.ROID == roid);
        if (row == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });

        var current = (row.StatusCode ?? "CRE").ToUpperInvariant();
        if (current is "PAID" or "VOIDED")
            return BadRequest(new { error = $"Lệnh {row.RONo} đã khóa sổ ({current}), không thể chuyển trạng thái." });

        var next = dto?.StatusCode?.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(next))
        {
            next = current switch
            {
                "CRE" or "PRT" or "HRO" => "INGA",
                "INGA" => "RPRD",
                "RPRD" => "CEND",
                "CEND" => "FNS",
                "FNS" => "PAID",
                _ => "PAID"
            };
        }

        int StageOrder(string s) => s switch
        {
            "CRE" or "PRT" or "HRO" => 1,
            "INGA" => 2,
            "RPRD" => 3,
            "CEND" => 4,
            "FNS" => 5,
            "PAID" => 6,
            _ => 0
        };
        if (StageOrder(next) <= StageOrder(current))
            return BadRequest(new { error = $"Không thể nhảy lùi trạng thái từ {current} sang {next}." });

        await ApplyRoStageAsync(row, next);
        await db.SaveChangesAsync();
        return Ok(new
        {
            message = $"Đã chuyển RO {row.RONo} → {HtcMobileGuards.MapSerRoStatusName(next)} ({row.ProgressPct}%)"
                      + (row.LoyaltyPointsEarned > 0 ? $" · +{row.LoyaltyPointsEarned} điểm Loyalty" : ""),
            item = MapRepairOrderSummary(row)
        });
    }

    /// <summary>Ghi bước mới của lệnh sửa chữa; giao xe hoặc thu tiền thì nhắc bảo dưỡng và cộng điểm đúng một lần.</summary>
    private async Task ApplyRoStageAsync(SerRoEntity row, string next)
    {
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        row.StatusCode = next;
        row.ProgressPct = next switch
        {
            "INGA" => 45,
            "RPRD" => 68,
            "CEND" => 85,
            "FNS" => 95,
            "PAID" => 100,
            _ => 20
        };
        if (next is "FNS" or "PAID")
        {
            row.CompletedAt ??= now;
            if (string.IsNullOrWhiteSpace(row.ActualDeliveryDate)) row.ActualDeliveryDate = now;
            if (next == "PAID") row.PaidAt = now;

            // Cập nhật nhắc bảo dưỡng cho Garage khách hàng
            var vehicle = await db.CustomerVehicles.FirstOrDefaultAsync(v =>
                (!string.IsNullOrWhiteSpace(row.VIN) && v.VIN == row.VIN)
                || (!string.IsNullOrWhiteSpace(row.PlateNo) && v.PlateNo == row.PlateNo));
            if (vehicle != null)
            {
                vehicle.NextMaintenanceDate = DateTime.Today.AddMonths(6).ToString("yyyy-MM-dd");
                if (int.TryParse(row.KM, out var km) && km > vehicle.OdometerKm)
                {
                    vehicle.OdometerKm = km;
                    vehicle.NextMaintenanceKm = km + 5000;
                }
                vehicle.LogLUDateTime = now;
            }

            // Tự động tích điểm Loyalty nếu khách có thẻ ACTIVE và chưa cộng điểm cho RO này
            if (row.LoyaltyPointsEarned == 0)
            {
                var card = await db.CrdCards.FirstOrDefaultAsync(c =>
                    c.CardStatus == "ACTIVE"
                    && ((!string.IsNullOrWhiteSpace(row.PlateNo) && c.PlateNo == row.PlateNo)
                        || (!string.IsNullOrWhiteSpace(row.CustomerMobile) && c.CustomerMobile == row.CustomerMobile)));
                if (card != null && HtcMobileGuards.CalcCustomerServiceFee(row) > 0 && !await db.CrdCardTransactions.AnyAsync(t => t.RefCode == row.RONo && t.DealPointType == "SERVICE"))
                {
                    var fee = HtcMobileGuards.CalcCustomerServiceFee(row);
                    var earned = Math.Max(25L, (long)Math.Floor(fee / 100000.0) * 10L);
                    row.LoyaltyPointsEarned = earned;
                    card.PointAvail += earned;
                    card.PointTotal += earned;
                    card.PointsInThePeriod += earned;
                    card.LogLUDateTime = now;

                    var txSeq = await db.CrdCardTransactions.AsNoTracking().CountAsync() + 1;
                    db.CrdCardTransactions.Add(new CrdCardTransactionEntity
                    {
                        AutoId = $"ROPT{DateTime.Now:yyMMdd}{txSeq:D3}",
                        RefCode = row.RONo,
                        DealPointType = "SERVICE",
                        CardNo = card.CardNo,
                        CardType = card.CardType,
                        CardTypeName = card.CardTypeName,
                        PointChTotal = earned,
                        AmountChTotal = earned * 1000,
                        CustomerCode = card.CustomerCode,
                        CustomerName = card.CustomerName,
                        PlateNo = row.PlateNo,
                        VIN = row.VIN,
                        TradeMarkCode = "HYUNDAI",
                        ModelCode = row.ModelCode,
                        ModelName = row.ModelName,
                        CreateDateTime = now,
                        LogLUDateTime = now,
                        DeletionStatus = "0",
                        DealerCode = row.DealerCode,
                        MemberNo = card.MemberNo,
                        AmountChAfter = card.Balance,
                        PointChRankTotal = earned,
                        PointExpiryDTime = DateTime.Now.AddYears(1).ToString("yyyy-MM-dd 23:59:59"),
                        AmountRef = Math.Round(fee, 0)
                    });
                }
            }
        }

        row.LogLUDateTime = now;
    }

    /// <summary>Theo dõi tiến độ sửa chữa trực tiếp theo Số RO, Biển số hoặc ROID cho Mobile Customer.</summary>
    [HttpGet("ro-tracker/{key}")]
    public async Task<IActionResult> TrackRepairOrder(string key)
    {
        var term = (key ?? "").Trim();
        if (string.IsNullOrEmpty(term)) return BadRequest(new { error = "Cần nhập Số RO hoặc Biển số xe." });
        var upper = term.ToUpperInvariant();
        var ro = await db.SerRos.AsNoTracking()
            .OrderByDescending(x => x.RoNumericId)
            .FirstOrDefaultAsync(x => x.ROID.ToUpper() == upper || x.RONo.ToUpper() == upper || (x.PlateNo != null && x.PlateNo.ToUpper() == upper));
        if (ro == null) return NotFound(new { error = $"Không tìm thấy lệnh sửa chữa khớp '{term}'." });

        var dealer = await db.MstDealers.AsNoTracking().FirstOrDefaultAsync(d => d.DealerCode == ro.DealerCode);
        var card = await db.CrdCards.AsNoTracking().FirstOrDefaultAsync(c => c.PlateNo == ro.PlateNo || c.CustomerMobile == ro.CustomerMobile);
        var claims = await db.SerWarrantyClaims.AsNoTracking().Where(w => w.ROID == ro.ROID || w.RONo == ro.RONo).ToListAsync();
        var st = (ro.StatusCode ?? "CRE").ToUpperInvariant();
        var stageIdx = st switch { "PAID" => 5, "FNS" => 4, "CEND" => 3, "RPRD" => 2, "INGA" => 1, _ => 0 };

        return Ok(new
        {
            ro = MapRepairOrderSummary(ro),
            dealer,
            cardSummary = card == null ? null : new { card.CardNo, card.CardType, card.PointAvail },
            claims,
            stages = new[]
            {
                new { code = "CRE", label = "Tiếp nhận xe", done = stageIdx >= 0, active = stageIdx == 0, time = ro.CheckInDateTime },
                new { code = "INGA", label = "Đang sửa chữa", done = stageIdx >= 1, active = stageIdx == 1, time = stageIdx >= 1 ? ro.LogLUDateTime : null },
                new { code = "RPRD", label = "Hoàn tất kỹ thuật", done = stageIdx >= 2, active = stageIdx == 2, time = stageIdx >= 2 ? ro.LogLUDateTime : null },
                new { code = "CEND", label = "Kiểm tra cuối (QC)", done = stageIdx >= 3, active = stageIdx == 3, time = stageIdx >= 3 ? ro.CompletedAt : null },
                new { code = "FNS", label = "Sẵn sàng giao xe", done = stageIdx >= 4, active = stageIdx == 4, time = ro.ActualDeliveryDate },
                new { code = "PAID", label = "Thanh toán & Tích điểm", done = stageIdx >= 5, active = stageIdx == 5, time = ro.PaidAt }
            }
        });
    }

    /// <summary>Chuyển trạng thái workflow lệnh sửa chữa (<c>CRE → INGA → RPRD → CEND → FNS</c>).</summary>
    [HttpPut("repair-orders/{roid}/status")]
    public async Task<IActionResult> UpdateRepairOrderStatus(string roid, [FromBody] StatusUpdateDto? dto)
    {
        var row = await db.SerRos.FirstOrDefaultAsync(x => x.ROID == roid);
        if (row == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        var current = (row.StatusCode ?? "CRE").ToUpperInvariant();
        if (current is "PAID" or "VOIDED")
            return BadRequest(new { error = $"Lệnh {row.RONo} đã khóa sổ ({current}), không thể đổi trạng thái." });

        var st = dto?.StatusCode?.Trim().ToUpperInvariant() ?? "";
        if (!HtcMobileGuards.AllowedSerRoStatuses.Contains(st))
            return BadRequest(new { error = $"Trạng thái {st} không hợp lệ." });

        int StageOrder(string s) => s switch
        {
            "CRE" or "PRT" or "HRO" => 1,
            "INGA" => 2,
            "RPRD" => 3,
            "CEND" => 4,
            "FNS" => 5,
            "PAID" => 6,
            _ => 0
        };
        if (StageOrder(st) <= StageOrder(current))
            return BadRequest(new { error = $"Không thể nhảy lùi trạng thái từ {current} sang {st}." });

        await ApplyRoStageAsync(row, st);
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
        if (input.PointAvail < 0 || input.PointTotal < 0 || input.PointsInThePeriod < 0 || input.Balance < 0 || input.TotalAmountMember < 0)
            return BadRequest(new { error = "Điểm và số dư của thẻ mới không được âm." });

        var count = await db.CrdCards.AsNoTracking().CountAsync() + 1;
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var cardType = string.IsNullOrWhiteSpace(input.CardType) ? "SILVER" : input.CardType.Trim().ToUpperInvariant();
        var cardTypeName = ResolveCardTypeName(cardType);

        var entity = new CrdCardEntity
        {
            MemberNo = string.IsNullOrWhiteSpace(input.MemberNo)
                ? await MobileRules.FreeNoAsync(db.CrdCards.Select(x => x.MemberNo), n => $"MEM{DateTime.Now:yyyy}{n:D4}", count)
                : input.MemberNo.Trim(),
            CardNo = string.IsNullOrWhiteSpace(input.CardNo)
                ? await MobileRules.FreeNoAsync(db.CrdCards.Select(x => x.CardNo), n => $"HTC-{cardType[..Math.Min(4, cardType.Length)]}-{n:D4}", count)
                : input.CardNo.Trim(),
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
        if (pts <= 0)
            return BadRequest(new { error = "Số điểm cộng phải lớn hơn 0. Muốn trừ điểm hãy lập phiếu điều chỉnh chờ duyệt." });
        if (!string.Equals(card.CardStatus, "ACTIVE", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = $"Thẻ {card.CardNo} đang ở trạng thái {card.CardStatus}, không thể cộng điểm." });
        if (await PointEntryExistsAsync(card.CardNo, dto?.RefCode, pts))
            return BadRequest(new { error = $"Chứng từ này đã được cộng điểm cho thẻ {card.CardNo}." });
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        card.PointAvail += pts;
        card.PointTotal += Math.Max(0, pts);
        card.PointsInThePeriod += Math.Max(0, pts);
        card.LogLUDateTime = now;

        var txCount = await db.CrdCardTransactions.AsNoTracking().CountAsync() + 1;
        db.CrdCardTransactions.Add(new CrdCardTransactionEntity
        {
            AutoId = $"TX{DateTime.Now:yyyyMM}{txCount:D3}",
            RefCode = string.IsNullOrWhiteSpace(dto?.RefCode) ? $"OPS-{txCount:D4}" : dto.RefCode.Trim(),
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

    /// <summary>Chống ghi hai lần: trùng số chứng từ cùng chiều cộng/trừ, hoặc không có số chứng từ mà vừa ghi y hệt trong 10 giây.</summary>
    private async Task<bool> PointEntryExistsAsync(string cardNo, string? refCode, long signedPoints)
    {
        var rows = db.CrdCardTransactions.AsNoTracking().Where(t => t.CardNo == cardNo && t.DeletionStatus != "1" && t.DealPointType != "POINT_REVERSAL");
        rows = signedPoints > 0 ? rows.Where(t => t.PointChTotal > 0) : rows.Where(t => t.PointChTotal < 0);
        if (!string.IsNullOrWhiteSpace(refCode))
        {
            var key = refCode.Trim();
            return await rows.AnyAsync(t => t.RefCode == key);
        }
        var since = DateTime.Now.AddSeconds(-10).ToString("yyyy-MM-dd HH:mm:ss");
        return await rows.AnyAsync(t => t.PointChTotal == signedPoints && string.Compare(t.CreateDateTime, since) >= 0);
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

        if (!string.Equals(card.CardStatus, "ACTIVE", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = $"Thẻ {card.CardNo} đang ở trạng thái {card.CardStatus}, không thể tiêu điểm." });
        if (!string.IsNullOrWhiteSpace(card.EffDateEnd) && DateTime.TryParse(card.EffDateEnd, out var expDt) && expDt.Date < DateTime.Today)
            return BadRequest(new { error = $"Thẻ {card.CardNo} đã hết hạn ngày {card.EffDateEnd}." });
        if (card.PointAvail < dto.Points)
            return BadRequest(new { error = $"Số điểm khả dụng ({card.PointAvail:N0}) không đủ để tiêu {dto.Points:N0} điểm." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var unitParam = await db.MstParams.AsNoTracking().FirstOrDefaultAsync(p => p.ParamCode == "UNITPOINTTOMONEY" && p.FlagActive == "1");
        var unitMoney = double.TryParse(unitParam?.ParamValue, out var parsedUnit) && parsedUnit > 0 ? parsedUnit : 1000.0;
        var amountVal = dto.AmountValue > 0 ? dto.AmountValue : dto.Points * unitMoney;
        if (amountVal > dto.Points * unitMoney)
            return BadRequest(new { error = $"{dto.Points:N0} điểm chỉ đổi được tối đa {dto.Points * unitMoney:N0} đ." });
        if (await PointEntryExistsAsync(card.CardNo, dto.RefCode, -dto.Points))
            return BadRequest(new { error = $"Chứng từ này đã được đổi điểm trên thẻ {card.CardNo}." });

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

        var txCount = await db.CrdCardTransactions.AsNoTracking().CountAsync() + 1;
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
        if (!string.Equals(card.CardStatus, "ACTIVE", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = $"Thẻ {card.CardNo} không ở trạng thái ACTIVE." });

        var prog = await db.MstPrograms.FirstOrDefaultAsync(x => x.ProgramCode.ToUpper() == progUpper);
        if (prog == null) return NotFound(new { error = $"Không tìm thấy chương trình {dto.ProgramCode}" });
        if (prog.FlagActive != "1")
            return BadRequest(new { error = $"Chương trình {prog.ProgramCode} hiện đang tạm ngưng." });

        var todayStr = DateTime.Today.ToString("yyyy-MM-dd");
        if (!string.IsNullOrWhiteSpace(prog.EffDateStart) && string.Compare(todayStr, prog.EffDateStart[..Math.Min(10, prog.EffDateStart.Length)], StringComparison.Ordinal) < 0)
            return BadRequest(new { error = $"Chương trình {prog.ProgramCode} chưa tới ngày hiệu lực ({prog.EffDateStart})." });
        if (!string.IsNullOrWhiteSpace(prog.EffDateEnd) && string.Compare(todayStr, prog.EffDateEnd[..Math.Min(10, prog.EffDateEnd.Length)], StringComparison.Ordinal) > 0)
            return BadRequest(new { error = $"Chương trình {prog.ProgramCode} đã hết hạn ({prog.EffDateEnd})." });

        int TierWeight(string? t) => (t ?? "").ToUpperInvariant() switch { "PLATINUM" => 3, "GOLD" => 2, "SILVER" => 1, _ => 1 };
        if (!string.IsNullOrWhiteSpace(prog.CardType) && !string.Equals(prog.CardType, "ALL", StringComparison.OrdinalIgnoreCase)
            && TierWeight(card.CardType) < TierWeight(prog.CardType))
            return BadRequest(new { error = $"Thẻ hạng {card.CardType} chưa đạt chuẩn hạng {prog.CardType} của chương trình {prog.ProgramCode}." });

        if (!string.IsNullOrWhiteSpace(prog.ModelCode) && !string.Equals(prog.ModelCode, "ALL", StringComparison.OrdinalIgnoreCase)
            && !string.Equals(card.ModelCode, prog.ModelCode, StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = $"Chương trình {prog.ProgramCode} chỉ áp dụng cho dòng xe {prog.ModelCode}." });

        if (prog.Qty > 0)
        {
            var usedByCard = await db.CrdCardTransactions
                .Where(t => t.CardNo == card.CardNo && t.PrProgramCode == prog.ProgramCode && t.DeletionStatus != "1")
                .SumAsync(t => (long?)t.QtyPrUsed) ?? 0L;
            if (usedByCard + qty > prog.Qty)
                return BadRequest(new { error = $"Thẻ {card.CardNo} đã dùng {usedByCard}/{prog.Qty} suất ưu đãi '{prog.ProgramName}'." });
        }

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var txCount = await db.CrdCardTransactions.AsNoTracking().CountAsync() + 1;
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
        if (ro == null) return BadRequest(new { error = $"Không tìm thấy lệnh sửa chữa {input.RONo}." });
        if (ro.StatusCode == "VOIDED") return BadRequest(new { error = $"Lệnh {ro.RONo} đã hủy, không lập hồ sơ được." });
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var seq = await db.SerWarrantyClaims.AsNoTracking().CountAsync() + 1;
        var entity = new SerWarrantyClaimEntity
        {
            ClaimNo = string.IsNullOrWhiteSpace(input.ClaimNo)
                ? await MobileRules.FreeNoAsync(db.SerWarrantyClaims.Select(x => x.ClaimNo), n => $"BH-{DateTime.Now:yyyy}-{n:D4}", seq)
                : input.ClaimNo.Trim(),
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
            ApprovedAmount = 0,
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
        if (!string.IsNullOrWhiteSpace(dto?.InsurerCode)) row.InsurerCode = dto.InsurerCode.Trim();
        if (!string.IsNullOrWhiteSpace(dto?.PolicyCode)) row.PolicyCode = dto.PolicyCode.Trim();
        if (!string.IsNullOrWhiteSpace(dto?.RejectReason)) row.RejectReason = dto.RejectReason.Trim();
        row.LogLUDateTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");

        if (row.ClaimType == "INSURANCE" && st is ("APPROVED" or "SETTLED") && !string.IsNullOrWhiteSpace(row.ROID))
        {
            var ro = await db.SerRos.FirstOrDefaultAsync(r => r.ROID == row.ROID || r.RONo == row.RONo);
            if (ro != null && row.ApprovedAmount > 0 && ro.StatusCode is not ("PAID" or "VOIDED"))
            {
                ro.InsurancePrice = row.ApprovedAmount;
                ro.ExpenseType = "ROINSURANCE";
                ro.LogLUDateTime = row.LogLUDateTime;
            }
        }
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
        var seq = await db.SerCsatReviews.AsNoTracking().CountAsync() + 1;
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
        SerVocTicketEntity? autoVoc = null;
        if (entity.Rating <= 3.0)
        {
            var vocSeq = await db.SerVocTickets.AsNoTracking().CountAsync() + 1;
            autoVoc = new SerVocTicketEntity
            {
                TicketNo = $"VOC-{DateTime.Now:yyyy}-{vocSeq:D4}",
                ReviewNo = entity.ReviewNo,
                ROID = entity.ROID,
                RONo = entity.RONo,
                DealerCode = entity.DealerCode ?? "HTC.HN01",
                CustomerName = entity.CustomerName,
                CustomerMobile = entity.CustomerMobile,
                Rating = entity.Rating,
                Priority = "HIGH",
                SlaDueAt = DateTime.Now.AddHours(4).ToString("yyyy-MM-dd HH:mm:ss"),
                RootCause = string.IsNullOrWhiteSpace(entity.FeedbackNote) ? $"Đánh giá {entity.Rating:0.0} sao ({entity.ServiceSpeed})" : entity.FeedbackNote,
                Status = "OPEN",
                AssignedTo = $"CSKH {entity.DealerCode}",
                CreatedAt = now
            };
            db.SerVocTickets.Add(autoVoc);
            db.SysWebhookOutboxes.Add(new SysWebhookOutboxEntity
            {
                EventCode = $"OUT-VOC-{autoVoc.TicketNo}",
                EventType = "VOC_SLA_4H_ALERT",
                TargetChannel = "ZALO_ZNS",
                TargetKey = autoVoc.TicketNo,
                PayloadJson = $"{{\"roNo\":\"{entity.RONo}\",\"rating\":{entity.Rating}}}",
                Status = "PENDING",
                CreatedAt = now
            });
        }
        await db.SaveChangesAsync();
        return Ok(new { message = autoVoc != null ? $"Đã ghi nhận đánh giá {entity.ReviewNo} & tự mở Ticket VOC {autoVoc.TicketNo}" : $"Đã ghi nhận đánh giá {entity.ReviewNo}", item = entity, vocTicket = autoVoc });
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
        r.AppNo,
        ProgressPct = r.ProgressPct > 0 ? r.ProgressPct : (r.StatusCode switch { "PAID" => 100, "FNS" => 95, "CEND" => 85, "RPRD" => 68, "INGA" => 45, _ => 20 }),
        r.CompletedAt,
        r.PaidAt,
        r.LoyaltyPointsEarned,
        r.CreateDateTime,
        r.LogLUDateTime
    };

    // ==================== 8. Customer Multi-Vehicle VIN Garage ====================

    [HttpGet("garage")]
    public async Task<IActionResult> ListGarage([FromQuery] string? q = null, [FromQuery] string? customerCode = null)
    {
        var vehicles = await db.CustomerVehicles.AsNoTracking().OrderBy(v => v.CustomerName).ThenBy(v => v.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(customerCode))
            vehicles = vehicles.Where(v => string.Equals(v.CustomerCode, customerCode.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            vehicles = vehicles.Where(v =>
                v.VIN.Contains(term, StringComparison.OrdinalIgnoreCase)
                || v.PlateNo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || v.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (v.CustomerMobile?.Contains(term, StringComparison.OrdinalIgnoreCase) ?? false)
                || v.ModelCode.Contains(term, StringComparison.OrdinalIgnoreCase)).ToList();
        }
        var ros = await db.SerRos.AsNoTracking().ToListAsync();
        var apps = await db.SerApps.AsNoTracking().ToListAsync();
        var enriched = vehicles.Select(v =>
        {
            var roCount = ros.Count(r => string.Equals(r.VIN, v.VIN, StringComparison.OrdinalIgnoreCase) || string.Equals(r.PlateNo, v.PlateNo, StringComparison.OrdinalIgnoreCase));
            var appCount = apps.Count(a => string.Equals(a.VIN, v.VIN, StringComparison.OrdinalIgnoreCase) || string.Equals(a.PlateNo, v.PlateNo, StringComparison.OrdinalIgnoreCase));
            var ownerVehicleCount = vehicles.Count(x => x.CustomerMobile == v.CustomerMobile);
            return new
            {
                v.Id, v.CustomerCode, v.CustomerName, v.CustomerMobile, v.PlateNo, v.VIN,
                v.TradeMarkCode, v.ModelCode, v.ModelName, v.YearModel, v.ColorName, v.OdometerKm,
                v.NextMaintenanceDate, v.NextMaintenanceKm, v.RecallFlag, v.RecallNote,
                v.DealerCode, v.IsPrimary, roCount, appCount, ownerVehicleCount
            };
        }).ToList();
        return Ok(new { itemCount = enriched.Count, items = enriched });
    }

    [HttpGet("garage/{vin}/timeline")]
    public async Task<IActionResult> GarageTimeline(string vin)
    {
        var key = vin.Trim().ToUpperInvariant();
        var v = await db.CustomerVehicles.AsNoTracking().FirstOrDefaultAsync(x => x.VIN.ToUpper() == key || x.PlateNo.ToUpper() == key);
        if (v == null) return NotFound(new { error = $"Không tìm thấy xe VIN/Biển số {vin}" });
        var apps = await db.SerApps.AsNoTracking().Where(a => a.PlateNo == v.PlateNo || a.VIN == v.VIN).OrderByDescending(a => a.Id).ToListAsync();
        var rawRos = await db.SerRos.AsNoTracking().Where(r => r.PlateNo == v.PlateNo || r.VIN == v.VIN).OrderByDescending(r => r.RoNumericId).ToListAsync();
        var ros = rawRos.Select(MapRepairOrderSummary).ToList();
        var claims = await db.SerWarrantyClaims.AsNoTracking().Where(w => w.PlateNo == v.PlateNo || w.VIN == v.VIN).OrderByDescending(w => w.Id).ToListAsync();
        var card = await db.CrdCards.AsNoTracking().FirstOrDefaultAsync(c => c.PlateNo == v.PlateNo || c.CustomerMobile == v.CustomerMobile);
        var siblingVehicles = await db.CustomerVehicles.AsNoTracking().Where(x => x.CustomerMobile == v.CustomerMobile && x.Id != v.Id).ToListAsync();
        return Ok(new { vehicle = v, siblingVehicles, appointments = apps, repairOrders = ros, warrantyClaims = claims, card });
    }

    [HttpPost("garage")]
    public async Task<IActionResult> CreateGarageVehicle([FromBody] CustomerVehicleEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.VIN) || string.IsNullOrWhiteSpace(input.PlateNo) || string.IsNullOrWhiteSpace(input.CustomerName))
            return BadRequest(new { error = "Cần nhập Tên chủ xe, Biển số và Số khung VIN." });
        var vin = input.VIN.Trim().ToUpperInvariant();
        if (await db.CustomerVehicles.AnyAsync(v => v.VIN.ToUpper() == vin))
            return BadRequest(new { error = $"Số khung VIN '{vin}' đã có trong Garage." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var model = string.IsNullOrWhiteSpace(input.ModelCode) ? "TUCSON" : input.ModelCode.Trim().ToUpperInvariant();
        var recall = await db.MstRecallCampaigns.AsNoTracking().FirstOrDefaultAsync(r => r.FlagActive == "1" && r.ModelCode == model);
        var entity = new CustomerVehicleEntity
        {
            CustomerCode = string.IsNullOrWhiteSpace(input.CustomerCode) ? $"CUS{DateTime.Now:HHmmss}" : input.CustomerCode.Trim(),
            CustomerName = input.CustomerName.Trim(),
            CustomerMobile = input.CustomerMobile?.Trim(),
            PlateNo = input.PlateNo.Trim().ToUpperInvariant(),
            VIN = vin,
            TradeMarkCode = "HYUNDAI",
            ModelCode = model,
            ModelName = string.IsNullOrWhiteSpace(input.ModelName) ? model : input.ModelName.Trim(),
            YearModel = input.YearModel > 2000 ? input.YearModel : DateTime.Today.Year,
            ColorName = input.ColorName?.Trim() ?? "Trắng Ngà",
            OdometerKm = input.OdometerKm,
            NextMaintenanceDate = string.IsNullOrWhiteSpace(input.NextMaintenanceDate) ? DateTime.Today.AddMonths(6).ToString("yyyy-MM-dd") : input.NextMaintenanceDate,
            NextMaintenanceKm = input.NextMaintenanceKm > 0 ? input.NextMaintenanceKm : input.OdometerKm + 5000,
            RecallFlag = recall != null,
            RecallNote = recall != null ? $"{recall.CampaignCode}: {recall.Title}" : null,
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            IsPrimary = input.IsPrimary,
            CreatedAt = now,
            LogLUDateTime = now
        };
        db.CustomerVehicles.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm xe {entity.PlateNo} ({entity.VIN}) vào Garage khách hàng", item = entity });
    }

    [HttpPut("garage/{id:int}")]
    public async Task<IActionResult> UpdateGarageVehicle(int id, [FromBody] CustomerVehicleEntity input)
    {
        var row = await db.CustomerVehicles.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy xe #{id}" });
        row.CustomerName = input.CustomerName?.Trim() ?? row.CustomerName;
        row.CustomerMobile = input.CustomerMobile?.Trim() ?? row.CustomerMobile;
        row.PlateNo = string.IsNullOrWhiteSpace(input.PlateNo) ? row.PlateNo : input.PlateNo.Trim().ToUpperInvariant();
        if (!string.IsNullOrWhiteSpace(input.ModelCode))
            row.ModelCode = input.ModelCode.Trim().ToUpperInvariant();
        if (!string.IsNullOrWhiteSpace(input.ModelName))
            row.ModelName = input.ModelName.Trim();
        else if (!string.IsNullOrWhiteSpace(input.ModelCode))
            row.ModelName = row.ModelCode;
        if (input.YearModel > 2000)
            row.YearModel = input.YearModel;
        row.ColorName = input.ColorName?.Trim() ?? row.ColorName;
        row.OdometerKm = input.OdometerKm;
        row.NextMaintenanceDate = input.NextMaintenanceDate ?? row.NextMaintenanceDate;
        row.NextMaintenanceKm = input.NextMaintenanceKm;
        row.DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? row.DealerCode : input.DealerCode.Trim();
        var recall = await db.MstRecallCampaigns.AsNoTracking()
            .FirstOrDefaultAsync(r => r.FlagActive == "1" && r.ModelCode == row.ModelCode);
        row.RecallFlag = recall != null;
        row.RecallNote = recall != null ? $"{recall.CampaignCode}: {recall.Title}" : null;
        row.LogLUDateTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật hồ sơ xe Garage", item = row });
    }

    [HttpDelete("garage/{id:int}")]
    public async Task<IActionResult> DeleteGarageVehicle(int id)
    {
        var row = await db.CustomerVehicles.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy xe #{id}" });
        db.CustomerVehicles.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa xe khỏi Garage", id });
    }

    // ==================== 9. Push Campaign & Conversion Analytics ====================

    [HttpGet("campaigns")]
    public async Task<IActionResult> ListPushCampaigns()
    {
        var items = await db.PushCampaigns.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var totalSent = items.Where(x => x.Status == "SENT").Sum(x => x.SentCount);
        var totalOpened = items.Sum(x => x.OpenedCount);
        var totalBooked = items.Sum(x => x.BookedCount);
        var openRate = totalSent > 0 ? Math.Round(totalOpened * 100.0 / totalSent, 1) : 0;
        var convRate = totalSent > 0 ? Math.Round(totalBooked * 100.0 / totalSent, 1) : 0;
        return Ok(new
        {
            summary = new { totalCampaigns = items.Count, totalSent, totalOpened, totalBooked, openRate, convRate },
            items
        });
    }

    [HttpPost("campaigns")]
    public async Task<IActionResult> CreatePushCampaign([FromBody] PushCampaignEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.Title))
            return BadRequest(new { error = "Cần nhập Tiêu đề chiến dịch Push/ZNS." });
        var seq = await db.PushCampaigns.AsNoTracking().CountAsync() + 1;
        var code = string.IsNullOrWhiteSpace(input.CampaignCode)
            ? await MobileRules.FreeNoAsync(db.PushCampaigns.Select(x => x.CampaignCode), n => $"CMP-{DateTime.Now:yyyyMM}-{n:D3}", seq)
            : input.CampaignCode.Trim().ToUpperInvariant();
        if (await db.PushCampaigns.AnyAsync(c => c.CampaignCode == code))
            return BadRequest(new { error = $"Mã chiến dịch '{code}' đã tồn tại." });
        var entity = new PushCampaignEntity
        {
            CampaignCode = code,
            Title = input.Title.Trim(),
            Channel = string.IsNullOrWhiteSpace(input.Channel) ? "PUSH" : input.Channel.Trim().ToUpperInvariant(),
            TargetSegment = string.IsNullOrWhiteSpace(input.TargetSegment) ? "ALL" : input.TargetSegment.Trim().ToUpperInvariant(),
            BodyPreview = input.BodyPreview?.Trim(),
            Status = "DRAFT",
            CreatedAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")
        };
        db.PushCampaigns.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã tạo chiến dịch {entity.CampaignCode}", item = entity });
    }

    [HttpPost("campaigns/{id:int}/send")]
    public async Task<IActionResult> SendPushCampaign(int id)
    {
        var cmp = await db.PushCampaigns.FirstOrDefaultAsync(x => x.Id == id);
        if (cmp == null) return NotFound(new { error = $"Không tìm thấy chiến dịch #{id}" });

        if (cmp.Status == "SENT") return BadRequest(new { error = $"Chiến dịch {cmp.CampaignCode} đã phát lúc {cmp.SentAt}." });
        if (cmp.Status == "QUEUED") return BadRequest(new { error = $"Chiến dịch {cmp.CampaignCode} đang ở hàng chờ gửi." });

        // Đếm khách thật theo số điện thoại. Lượt nhận, mở và đặt hẹn chỉ có khi cổng gửi tin trả về, không ước lượng.
        var cards = db.CrdCards.AsNoTracking().Where(c => c.CardStatus == "ACTIVE");
        var cars = db.CustomerVehicles.AsNoTracking();
        var dueBy = DateTime.Today.AddDays(30).ToString("yyyy-MM-dd");
        var phones = cmp.TargetSegment switch
        {
            "PLATINUM" => await cards.Where(c => c.CardType == "PLATINUM").Select(c => c.CustomerMobile).ToListAsync(),
            "RECALL" => await cars.Where(v => v.RecallFlag).Select(v => v.CustomerMobile).ToListAsync(),
            "DUE_MAINTENANCE" => await cars.Where(v => v.NextMaintenanceDate != null && string.Compare(v.NextMaintenanceDate, dueBy) <= 0).Select(v => v.CustomerMobile).ToListAsync(),
            _ => (await cards.Select(c => c.CustomerMobile).ToListAsync()).Concat(await cars.Select(v => v.CustomerMobile).ToListAsync()).ToList()
        };
        var audience = phones.Where(p => !string.IsNullOrWhiteSpace(p)).Distinct().Count();
        cmp.SentCount = audience;
        db.SysWebhookOutboxes.Add(new SysWebhookOutboxEntity
        {
            EventCode = $"OUT-{cmp.CampaignCode}",
            EventType = "PUSH_CAMPAIGN",
            TargetChannel = cmp.Channel == "ZALO_ZNS" ? "ZALO_ZNS" : "HYUNDAIME_PUSH",
            TargetKey = cmp.CampaignCode,
            PayloadJson = JsonSerializer.Serialize(new { campaignCode = cmp.CampaignCode, segment = cmp.TargetSegment, audience }),
            Status = "PENDING",
            CreatedAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")
        });
        cmp.Status = "QUEUED"; // chỉ thành SENT khi sự kiện trong hàng chờ được xác nhận đã gửi
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã đưa chiến dịch {cmp.CampaignCode} vào hàng chờ gửi cho {audience:N0} khách. App chưa nối cổng gửi tin nên chưa có tin nào được gửi.", item = cmp });
    }

    [HttpDelete("campaigns/{id:int}")]
    public async Task<IActionResult> DeletePushCampaign(int id)
    {
        var row = await db.PushCampaigns.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy chiến dịch #{id}" });
        db.PushCampaigns.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa chiến dịch Push", id });
    }

    // ==================== 10. Master Data CRUD (Dealers, Advisors, CardTypes, Programs Edit) ====================

    [HttpGet("masters/dealers")]
    public async Task<IActionResult> ListDealers() =>
        Ok(new { items = await db.MstDealers.AsNoTracking().OrderBy(d => d.DealerCode).ToListAsync() });

    [HttpPost("masters/dealers")]
    public async Task<IActionResult> SaveDealer([FromBody] MstDealerEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.DealerCode) || string.IsNullOrWhiteSpace(input.DealerName))
            return BadRequest(new { error = "Cần nhập Mã đại lý và Tên đại lý." });
        var code = input.DealerCode.Trim().ToUpperInvariant();
        if (input.Id > 0)
        {
            var row = await db.MstDealers.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound(new { error = $"Không tìm thấy đại lý #{input.Id}" });
            row.DealerName = input.DealerName.Trim();
            row.DealerType = input.DealerType;
            row.ProvinceName = input.ProvinceName?.Trim();
            row.Address = input.Address?.Trim();
            row.Phone = input.Phone?.Trim();
            row.DirectorName = input.DirectorName?.Trim();
            row.ServiceBaysCount = Math.Max(1, input.ServiceBaysCount);
            row.SlotsPerHour = Math.Max(1, input.SlotsPerHour);
            row.FlagActive = input.FlagActive;
            await db.SaveChangesAsync();
            return Ok(new { message = "Đã cập nhật đại lý", item = row });
        }
        if (await db.MstDealers.AnyAsync(d => d.DealerCode == code))
            return BadRequest(new { error = $"Mã đại lý '{code}' đã tồn tại." });
        input.DealerCode = code;
        input.CreatedAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        db.MstDealers.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm đại lý {code}", item = input });
    }

    [HttpDelete("masters/dealers/{id:int}")]
    public async Task<IActionResult> DeleteDealer(int id)
    {
        var row = await db.MstDealers.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy đại lý #{id}" });
        db.MstDealers.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa đại lý", id });
    }

    [HttpGet("masters/advisors")]
    public async Task<IActionResult> ListAdvisors() =>
        Ok(new { items = await db.MstServiceAdvisors.AsNoTracking().OrderBy(a => a.AdvisorCode).ToListAsync() });

    [HttpPost("masters/advisors")]
    public async Task<IActionResult> SaveAdvisor([FromBody] MstServiceAdvisorEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.AdvisorCode) || string.IsNullOrWhiteSpace(input.FullName))
            return BadRequest(new { error = "Cần nhập Mã CVDV và Họ tên." });
        var code = input.AdvisorCode.Trim().ToUpperInvariant();
        if (input.Id > 0)
        {
            var row = await db.MstServiceAdvisors.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound(new { error = $"Không tìm thấy CVDV #{input.Id}" });
            row.FullName = input.FullName.Trim();
            row.DealerCode = input.DealerCode;
            row.RoleType = input.RoleType;
            row.Specialty = input.Specialty?.Trim();
            row.Phone = input.Phone?.Trim();
            row.CertificationLevel = input.CertificationLevel?.Trim();
            row.MaxDailyAppointments = Math.Max(1, input.MaxDailyAppointments);
            row.FlagActive = input.FlagActive;
            await db.SaveChangesAsync();
            return Ok(new { message = "Đã cập nhật CVDV", item = row });
        }
        if (await db.MstServiceAdvisors.AnyAsync(a => a.AdvisorCode == code))
            return BadRequest(new { error = $"Mã CVDV '{code}' đã tồn tại." });
        input.AdvisorCode = code;
        db.MstServiceAdvisors.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm CVDV {code}", item = input });
    }

    [HttpDelete("masters/advisors/{id:int}")]
    public async Task<IActionResult> DeleteAdvisor(int id)
    {
        var row = await db.MstServiceAdvisors.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy CVDV #{id}" });
        db.MstServiceAdvisors.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa CVDV", id });
    }

    [HttpGet("masters/card-types")]
    public async Task<IActionResult> ListCardTypes() =>
        Ok(new { items = await db.MstCardTypes.AsNoTracking().OrderBy(x => x.CardType).ToListAsync() });

    [HttpPost("masters/card-types")]
    public async Task<IActionResult> SaveCardType([FromBody] MstCardTypeEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.CardType) || string.IsNullOrWhiteSpace(input.CardTypeName))
            return BadRequest(new { error = "Cần nhập Mã hạng thẻ và Tên hạng thẻ." });
        var code = input.CardType.Trim().ToUpperInvariant();
        if (input.Id > 0)
        {
            var row = await db.MstCardTypes.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound(new { error = $"Không tìm thấy hạng thẻ #{input.Id}" });
            row.CardTypeName = input.CardTypeName.Trim();
            row.LogLUDateTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
            await db.SaveChangesAsync();
            return Ok(new { message = "Đã cập nhật hạng thẻ", item = row });
        }
        if (await db.MstCardTypes.AnyAsync(x => x.CardType == code))
            return BadRequest(new { error = $"Hạng thẻ '{code}' đã tồn tại." });
        input.CardType = code;
        input.LogLUDateTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        db.MstCardTypes.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm hạng thẻ {code}", item = input });
    }

    [HttpPut("programs/{programCode}")]
    public async Task<IActionResult> UpdateProgram(string programCode, [FromBody] MstProgramEntity input)
    {
        var codeUpper = programCode.Trim().ToUpperInvariant();
        var row = await db.MstPrograms.FirstOrDefaultAsync(x => x.ProgramCode.ToUpper() == codeUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy chương trình {programCode}" });
        row.ProgramName = string.IsNullOrWhiteSpace(input.ProgramName) ? row.ProgramName : input.ProgramName.Trim();
        row.ProgramDesc = input.ProgramDesc?.Trim() ?? row.ProgramDesc;
        row.Qty = input.Qty;
        row.Point = input.Point;
        row.DiscountRate = input.DiscountRate;
        row.CardType = string.IsNullOrWhiteSpace(input.CardType) ? row.CardType : input.CardType.Trim().ToUpperInvariant();
        row.ModelCode = string.IsNullOrWhiteSpace(input.ModelCode) ? row.ModelCode : input.ModelCode.Trim().ToUpperInvariant();
        row.FlagActive = string.IsNullOrWhiteSpace(input.FlagActive) ? row.FlagActive : input.FlagActive;
        row.LogLUDateTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã cập nhật chương trình {row.ProgramCode}", item = row });
    }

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
public record WarrantyStatusDto(string? Status, double? ApprovedAmount, string? InsurerCode = null, string? PolicyCode = null, string? RejectReason = null);

/// <summary>DTO chuyển tiếp Gateway API nội bộ.</summary>
public record GatewayProxyDto(string? Path, JsonElement? Payload);
