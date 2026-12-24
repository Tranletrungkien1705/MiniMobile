using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;

namespace MiniMobile.Controllers;

/// <summary>
/// Port 1:1 từ ERP.HTCMobile.Web/Controllers/AppointmentServiceController.cs (2 actions + tra cứu/xác nhận).
/// Bảng: Ser_App.
/// </summary>
[ApiController]
[Authorize]
[Route("api/[controller]/[action]")]
public class AppointmentServiceController(AppDbContext db) : ControllerBase
{
    /// <summary>
    /// POST /api/AppointmentService/CreateServiceApp
    /// Nguồn: AppointmentServiceController.cs:24-120 + BizCarSv.TVO.cs:1808-2435.
    /// Lưu đủ 12 trường input vào bảng Ser_App với AppStatus='1', Source='HYUNDAIME', CreatedDate='yyyy-MM-dd HH:mm'.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileSVCreateServiceApp<CreateServiceApp>>> CreateServiceApp(
        [FromBody] CreateServiceAppInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload CreateServiceAppInput không được rỗng." });

        var result = new CreateServiceApp();
        var errParams = new List<(string, string)>
        {
            ("strControllerName", "CreateServiceApp"),
            ("dtimeSys", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"))
        };

        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);

            if (string.IsNullOrWhiteSpace(input.strCustomerName))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidCustomerName", errParams);
            if (string.IsNullOrWhiteSpace(input.strCustomerMobile))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidCustomerMobile", errParams);
            if (string.IsNullOrWhiteSpace(input.strCustomerAddress))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidCustomerAddress", errParams);
            if (string.IsNullOrWhiteSpace(input.strPlateNo))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidPlateNo", errParams);
            if (string.IsNullOrWhiteSpace(input.strTradeMarkCode))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidTradeMarkCode", errParams);
            if (string.IsNullOrWhiteSpace(input.strAppDateTime))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidAppDateTime", errParams);
            if (string.IsNullOrWhiteSpace(input.strAppTime))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidAppTime", errParams);
            if (string.IsNullOrWhiteSpace(input.strCusRequest))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidCusRequest", errParams);
            if (string.IsNullOrWhiteSpace(input.strDealerCode))
                throw new HtcMobileException("HTCMobileTVO_Ser_App_Create_Check_InvalidDealerCode", errParams);

            var stdAppDate = HtcMobileGuards.StdDTime(input.strAppDateTime);

            var dealer = input.strDealerCode.Trim();
            var todayPrefix = $"{dealer}-{DateTime.Now:yyMMdd}";
            var existingToday = await db.SerApps.AsNoTracking()
                .CountAsync(x => x.AppNo.StartsWith(todayPrefix));
            var appNo = $"{todayPrefix}{(existingToday + 1):D3}";
            var appCode = $"APP{DateTime.Now:yyyyMMddHHmmssfff}";
            var now = DateTime.Now;

            var entity = new SerAppEntity
            {
                AppCode = appCode,
                AppNo = appNo,
                AppStatus = "1", // BizCarSv.TVO.cs:2408 — tạo mới ở trạng thái '1' (chưa xác nhận)
                Source = "HYUNDAIME", // BizCarSv.TVO.cs:2429
                CustomerCode = null,
                CustomerName = input.strCustomerName?.Trim(),
                CustomerMobile = input.strCustomerMobile?.Trim(),
                CustomerIDCardNo = input.strCustomerIDCardNo?.Trim(),
                CustomerAddress = input.strCustomerAddress?.Trim(),
                PlateNo = input.strPlateNo.Trim(),
                VIN = null,
                TradeMarkCode = input.strTradeMarkCode?.Trim(),
                ModelCode = input.strModelCode?.Trim(),
                ModelName = null,
                AppDateTime = stdAppDate,
                AppTime = input.strAppTime?.Trim(),
                CusRequest = input.strCusRequest?.Trim(),
                CVDVCode = input.strCVDVCode?.Trim(),
                CVDVName = input.strCVDVCode?.Trim(),
                DealerCode = dealer,
                CreateDateTime = now.ToString("yyyy-MM-dd HH:mm"), // BizCarSv.TVO.cs:2399 — không giây
                LogLUDTime = now.ToString("yyyy-MM-dd HH:mm:ss")
            };

            db.SerApps.Add(entity);
            await db.SaveChangesAsync();

            result.AppNo = appNo;
            return Ok(new ServiceResultMobileSVCreateServiceApp<CreateServiceApp>
            {
                Message = "0",
                CreateServiceApp = result
            });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobileSVCreateServiceApp<CreateServiceApp>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "CreateServiceApp", errParams),
                CreateServiceApp = result
            });
        }
    }

    /// <summary>
    /// POST /api/AppointmentService/ServiceApp_Get
    /// Nguồn: AppointmentServiceController.cs:122-214 + HTCMobileTVO.cs:493-498 + BizCarSv.TVO.cs:888-1025.
    /// Chỉ trả bản ghi AppStatus='2'; ItemCount đếm SAU cắt trang (MyCount trên #tbl_Ser_App_Filter).
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobile<GetServiceApp>>> ServiceApp_Get(
        [FromBody] GetServiceAppInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetServiceAppInput không được rỗng." });

        var result = new GetServiceApp();
        var errParams = new List<(string, string)>
        {
            ("strControllerName", "ServiceAppGet"),
            ("dtimeSys", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"))
        };

        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);

            var count = HtcMobileGuards.RefineCount(input.Count);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrEmpty(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);

            // BizCarSv.TVO.cs:1006 — and ro.AppStatus in ('2')
            var rows = await db.SerApps
                .AsNoTracking()
                .Where(x => x.AppStatus == "2")
                .OrderByDescending(x => x.Id)
                .ToListAsync();

            var filtered = rows
                .Where(x => HtcMobileGuards.InDateRange(x.LogLUDTime, fromDate, toDate))
                .Take((int)Math.Min(count, int.MaxValue))
                .Select(MapToDto)
                .ToList();

            // BizCarSv.TVO.cs:1023 — MyCount đếm trên bảng đã lọc cắt trang (#tbl_Ser_App_Filter)
            result.ItemCount = filtered.Count;
            result.Items = filtered;

            return Ok(new ServiceResultMobile<GetServiceApp>
            {
                Message = "0",
                Customers = result
            });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobile<GetServiceApp>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "ServiceAppGet", errParams),
                Customers = result
            });
        }
    }

    /// <summary>GET /api/AppointmentService/ServiceApps — liệt kê toàn bộ lịch hẹn (cả '1' chờ xác nhận, '2' đã xác nhận, '0' đã hủy).</summary>
    [HttpGet("/api/AppointmentService/ServiceApps")]
    public async Task<IActionResult> ListAllServiceApps([FromQuery] string? q = null, [FromQuery] string? status = null)
    {
        var query = db.SerApps.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim();
            query = query.Where(x => x.AppStatus == st);
        }

        var rows = await query.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            rows = rows.Where(x =>
                x.AppNo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || x.AppCode.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (x.CustomerName != null && x.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.CustomerMobile != null && x.CustomerMobile.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.PlateNo != null && x.PlateNo.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.DealerCode != null && x.DealerCode.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.ModelCode != null && x.ModelCode.Contains(term, StringComparison.OrdinalIgnoreCase))).ToList();
        }

        return Ok(new { itemCount = rows.Count, items = rows });
    }

    /// <summary>GET /api/AppointmentService/ServiceApp/{appNo} — tra cứu chi tiết phiếu hẹn theo AppNo (hỗ trợ round-trip &amp; 404).</summary>
    [HttpGet("/api/AppointmentService/ServiceApp/{appNo}")]
    public async Task<IActionResult> GetByAppNo(string appNo)
    {
        if (string.IsNullOrWhiteSpace(appNo)) return BadRequest(new { error = "AppNo không hợp lệ." });
        var appNoUpper = appNo.Trim().ToUpperInvariant();
        var row = await db.SerApps.AsNoTracking().FirstOrDefaultAsync(x => x.AppNo.ToUpper() == appNoUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy lịch hẹn AppNo={appNo}" });
        return Ok(new
        {
            row.Id,
            row.AppCode,
            row.AppNo,
            row.AppStatus,
            row.ConvertedRONo,
            row.CheckedInAt,
            row.Source,
            row.CustomerCode,
            row.CustomerName,
            row.CustomerMobile,
            row.CustomerIDCardNo,
            row.CustomerAddress,
            row.PlateNo,
            row.VIN,
            row.TradeMarkCode,
            row.ModelCode,
            row.ModelName,
            row.AppDateTime,
            row.AppTime,
            row.CusRequest,
            row.CVDVCode,
            row.CVDVName,
            row.DealerCode,
            row.CreateDateTime,
            row.LogLUDTime
        });
    }

    /// <summary>PUT /api/AppointmentService/ServiceApp/{appNo} — cập nhật thông tin lịch hẹn.</summary>
    [HttpPut("/api/AppointmentService/ServiceApp/{appNo}")]
    public async Task<IActionResult> UpdateServiceApp(string appNo, [FromBody] CreateServiceAppInput? input)
    {
        if (string.IsNullOrWhiteSpace(appNo) || input == null)
            return BadRequest(new { error = "AppNo và dữ liệu cập nhật không hợp lệ." });
        var appNoUpper = appNo.Trim().ToUpperInvariant();
        var row = await db.SerApps.FirstOrDefaultAsync(x => x.AppNo.ToUpper() == appNoUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy lịch hẹn AppNo={appNo}" });

        if (!string.IsNullOrWhiteSpace(input.strCustomerName)) row.CustomerName = input.strCustomerName.Trim();
        if (!string.IsNullOrWhiteSpace(input.strCustomerMobile)) row.CustomerMobile = input.strCustomerMobile.Trim();
        if (input.strCustomerIDCardNo != null) row.CustomerIDCardNo = input.strCustomerIDCardNo.Trim();
        if (!string.IsNullOrWhiteSpace(input.strCustomerAddress)) row.CustomerAddress = input.strCustomerAddress.Trim();
        if (!string.IsNullOrWhiteSpace(input.strPlateNo)) row.PlateNo = input.strPlateNo.Trim();
        if (!string.IsNullOrWhiteSpace(input.strTradeMarkCode)) row.TradeMarkCode = input.strTradeMarkCode.Trim();
        if (input.strModelCode != null) row.ModelCode = input.strModelCode.Trim();
        if (!string.IsNullOrWhiteSpace(input.strAppDateTime)) row.AppDateTime = HtcMobileGuards.StdDTime(input.strAppDateTime);
        if (!string.IsNullOrWhiteSpace(input.strAppTime)) row.AppTime = input.strAppTime.Trim();
        if (!string.IsNullOrWhiteSpace(input.strCusRequest)) row.CusRequest = input.strCusRequest.Trim();
        if (input.strCVDVCode != null)
        {
            row.CVDVCode = input.strCVDVCode.Trim();
            row.CVDVName = input.strCVDVCode.Trim();
        }
        if (!string.IsNullOrWhiteSpace(input.strDealerCode)) row.DealerCode = input.strDealerCode.Trim();
        row.LogLUDTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật lịch hẹn", item = row });
    }

    /// <summary>PUT /api/AppointmentService/ServiceApp/{appNo}/confirm — chuyển AppStatus từ '1' sang '2' (đại lý xác nhận).</summary>
    [HttpPut("/api/AppointmentService/ServiceApp/{appNo}/confirm")]
    public async Task<IActionResult> ConfirmServiceApp(string appNo)
    {
        if (string.IsNullOrWhiteSpace(appNo)) return BadRequest(new { error = "AppNo không hợp lệ." });
        var appNoUpper = appNo.Trim().ToUpperInvariant();
        var row = await db.SerApps.FirstOrDefaultAsync(x => x.AppNo.ToUpper() == appNoUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy lịch hẹn AppNo={appNo}" });
        if (row.AppStatus == "0")
            return BadRequest(new { error = $"Lịch hẹn {row.AppNo} đã hủy, không thể xác nhận lại." });
        if (row.AppStatus == "3")
            return BadRequest(new { error = $"Lịch hẹn {row.AppNo} đã tiếp nhận sang RO {row.ConvertedRONo}." });
        if (row.AppStatus == "2")
            return BadRequest(new { error = $"Lịch hẹn {row.AppNo} đã được xác nhận trước đó." });
        row.AppStatus = "2";
        row.LogLUDTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xác nhận lịch hẹn", row.AppNo, row.AppStatus, row.LogLUDTime });
    }

    /// <summary>PUT /api/AppointmentService/ServiceApp/{appNo}/cancel — hủy lịch hẹn (AppStatus='0').</summary>
    [HttpPut("/api/AppointmentService/ServiceApp/{appNo}/cancel")]
    public async Task<IActionResult> CancelServiceApp(string appNo)
    {
        if (string.IsNullOrWhiteSpace(appNo)) return BadRequest(new { error = "AppNo không hợp lệ." });
        var appNoUpper = appNo.Trim().ToUpperInvariant();
        var row = await db.SerApps.FirstOrDefaultAsync(x => x.AppNo.ToUpper() == appNoUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy lịch hẹn AppNo={appNo}" });
        if (row.AppStatus == "3")
            return BadRequest(new { error = $"Lịch hẹn {row.AppNo} đã tiếp nhận sang RO {row.ConvertedRONo}, không thể hủy." });
        row.AppStatus = "0";
        row.LogLUDTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã hủy lịch hẹn", row.AppNo, row.AppStatus, row.LogLUDTime });
    }

    /// <summary>DELETE /api/AppointmentService/ServiceApp/{appNo} — xóa phiếu lịch hẹn.</summary>
    [HttpDelete("/api/AppointmentService/ServiceApp/{appNo}")]
    public async Task<IActionResult> DeleteServiceApp(string appNo)
    {
        if (string.IsNullOrWhiteSpace(appNo)) return BadRequest(new { error = "AppNo không hợp lệ." });
        var appNoUpper = appNo.Trim().ToUpperInvariant();
        var row = await db.SerApps.FirstOrDefaultAsync(x => x.AppNo.ToUpper() == appNoUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy lịch hẹn AppNo={appNo}" });
        db.SerApps.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa lịch hẹn", appNo = row.AppNo });
    }

    private static DMSSV_GetServiceApp MapToDto(SerAppEntity x) => new()
    {
        CustomerCode = x.CustomerCode,
        CustomerName = x.CustomerName,
        CustomerMobile = x.CustomerMobile,
        CustomerIDCardNo = x.CustomerIDCardNo,
        PlateNo = x.PlateNo,
        VIN = x.VIN,
        TradeMarkCode = x.TradeMarkCode,
        ModelCode = x.ModelCode,
        ModelName = x.ModelName,
        AppDateTime = x.AppDateTime,
        AppTime = x.AppTime,
        CusRequest = x.CusRequest,
        DealerCode = x.DealerCode,
        AppCode = x.AppCode,
        AppNo = x.AppNo,
        CVDVName = x.CVDVName,
        CreateDateTime = x.CreateDateTime,
        LogLUDTime = x.LogLUDTime
    };
}
