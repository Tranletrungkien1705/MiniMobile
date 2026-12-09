using System.Globalization;
using System.Net;
using System.Text;
using MiniMobile.Models;

namespace MiniMobile.Services;

// ============================================================================
// GUARDS, VALIDATORS & ERROR FORMATTERS — port 1:1 từ ERP.HTCMobile.Utils/Utils.cs,
// ERP.HTCMobile.Constants/Const.Main.BE.cs, Error.DMS.Chain.cs & ApiControllerBase.cs
// ============================================================================

public class HtcMobileException : Exception
{
    public string ErrorCode { get; }
    public List<(string Key, string Value)> ErrorParams { get; }

    public HtcMobileException(string errorCode, IEnumerable<(string Key, string Value)>? errorParams = null)
        : base(errorCode)
    {
        ErrorCode = errorCode;
        ErrorParams = errorParams?.ToList() ?? new();
    }
}

public static class HtcMobileGuards
{
    /// <summary>Const.Main.BE.cs:54 — giới hạn bản ghi mặc định khi Count == 0.</summary>
    public const long RecordCountMax = 12345600;
    public const string DefaultFromDate = "1900-01-01 00:00:00";
    public const string DefaultToDate = "2100-01-01 23:59:59";
    public const string ErrGatewayAuthFailed = "ErrERP.HTCMobile.CmSys_GatewayAuthenticateFailed";
    public const string ErrDateTimeOutOfRange = "MyBiz.DateTimeOutOfRange";

    public static string DefaultGwUserCode =>
        Environment.GetEnvironmentVariable("HTC_GW_USER") ?? string.Empty;
    public static string DefaultGwPassword =>
        Environment.GetEnvironmentVariable("HTC_GW_PASS") ?? string.Empty;

    public static readonly HashSet<string> ValidMemberRegisterStatuses = new(StringComparer.Ordinal)
    {
        "PENDING", "APPROVE", "FINISH", "CANCEL", "REJECT"
    };

    public static readonly HashSet<string> AllowedSerRoStatuses = new(StringComparer.Ordinal)
    {
        "CRE", "PRT", "HRO", "INGA", "RPRD", "CEND", "FNS", "PAID"
    };

    public static readonly HashSet<string> AllowedUsedServiceRoTypes = new(StringComparer.Ordinal)
    {
        "BDD", "SCC", "SCD", "SCS"
    };

    public static readonly HashSet<string> AllowedUsedServiceExpenseTypes = new(StringComparer.Ordinal)
    {
        "ROREPAIR", "ROINSURANCE"
    };

    /// <summary>
    /// ERP.HTCMobile.Utils/Utils.cs:1763-1788 — CheckGatewayAuthentication_OS.
    /// Giữ nguyên lệch tinh vi của nguồn: GwUserCode so KHÔNG phân biệt hoa/thường,
    /// GwPassword so CÓ phân biệt hoa/thường.
    /// </summary>
    public static void CheckGatewayAuthentication_OS(string? gwUserCode, string? gwPassword, List<(string, string)> errParams)
    {
        var configuredUser = DefaultGwUserCode;
        var configuredPass = DefaultGwPassword;
        if (string.IsNullOrWhiteSpace(configuredUser) || string.IsNullOrWhiteSpace(configuredPass))
        {
            errParams.Add(("Check.strGwUserCode", gwUserCode ?? ""));
            errParams.Add(("Check.GatewayConfig", "MISSING_ENV_HTC_GW_USER_OR_PASS"));
            throw new HtcMobileException(ErrGatewayAuthFailed, errParams);
        }
        var userOk = string.Equals(gwUserCode?.Trim(), configuredUser, StringComparison.OrdinalIgnoreCase);
        var passOk = string.Equals(gwPassword, configuredPass, StringComparison.Ordinal);
        if (!userOk || !passOk)
        {
            errParams.Add(("Check.strGwUserCode", gwUserCode ?? ""));
            errParams.Add(("Check.strGwPassword", gwPassword ?? ""));
            throw new HtcMobileException(ErrGatewayAuthFailed, errParams);
        }
    }

    /// <summary>
    /// ERP.HTCMobile.Utils/Utils.cs:106-113 — StdDTime.
    /// Chặn khoảng [1900-01-01 00:00:00 .. 2100-01-01 23:59:59], ném MyBiz.DateTimeOutOfRange.
    /// </summary>
    public static string? StdDTime(string? objDTime)
    {
        if (string.IsNullOrEmpty(objDTime)) return null;
        if (!TryParseDateTime(objDTime, out var dt))
            throw new HtcMobileException("MyBiz.InvalidDateTime", new[] { ("Input", objDTime) });
        var min = new DateTime(1900, 1, 1, 0, 0, 0);
        var max = new DateTime(2100, 1, 1, 23, 59, 59);
        if (dt < min || dt > max)
            throw new HtcMobileException(ErrDateTimeOutOfRange, new[] { ("Input", objDTime) });
        return dt.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// 2021.1.TCMotor/TERP.Utils/Utils.cs:235-242 — StandardizeDate ở tầng WS (cắt giờ → yyyy-MM-dd).
    /// Dùng cho GetServiceReminders (BizCarSv.TVO.cs:705-706).
    /// </summary>
    public static string? StandardizeDate(string? objDate)
    {
        if (string.IsNullOrWhiteSpace(objDate)) return null;
        if (!TryParseDateTime(objDate, out var dt))
            throw new HtcMobileException("MyBiz.InvalidDate", new[] { ("Input", objDate) });
        var min = new DateTime(1900, 1, 1);
        var max = new DateTime(2100, 1, 1);
        if (dt.Date < min || dt.Date > max)
            throw new HtcMobileException(ErrDateTimeOutOfRange, new[] { ("Input", objDate) });
        return dt.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    }

    public static bool TryParseDateTime(string input, out DateTime result)
    {
        var formats = new[]
        {
            "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm", "yyyy-MM-dd",
            "yyyy/MM/dd HH:mm:ss", "yyyy/MM/dd HH:mm", "yyyy/MM/dd",
            "dd/MM/yyyy HH:mm:ss", "dd/MM/yyyy", "yyyy-MM-ddTHH:mm:ss"
        };
        if (DateTime.TryParseExact(input.Trim(), formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out result))
            return true;
        return DateTime.TryParse(input.Trim(), CultureInfo.InvariantCulture, DateTimeStyles.None, out result);
    }

    public static long RefineCount(long count) => count <= 0 ? RecordCountMax : count;

    /// <summary>
    /// Chuẩn hóa chuỗi ngày về dạng yyyy-MM-dd HH:mm:ss để so sánh chuỗi trong SQLite không sập bẫy
    /// ("2026-09-29 00:00:00" &lt;= "2026-09-29" cho false).
    /// </summary>
    public static string PadDTime(string? value, bool endOfDayIfDateOnly = false)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var s = value.Trim();
        if (s.Length == 10) return endOfDayIfDateOnly ? s + " 23:59:59" : s + " 00:00:00";
        if (s.Length == 16) return s + ":00";
        return s;
    }

    public static bool InDateRange(string? value, string? fromDate, string? toDate)
    {
        var v = PadDTime(value);
        if (string.IsNullOrEmpty(v)) return false;
        var f = string.IsNullOrEmpty(fromDate) ? DefaultFromDate : PadDTime(fromDate);
        var t = string.IsNullOrEmpty(toDate) ? DefaultToDate : PadDTime(toDate, endOfDayIfDateOnly: true);
        return string.Compare(v, f, StringComparison.Ordinal) >= 0
            && string.Compare(v, t, StringComparison.Ordinal) <= 0;
    }

    /// <summary>BizCarSv.TVO.cs:2794-2805 — ánh xạ StatusCode sang StatusName tiếng Việt.</summary>
    public static string MapSerRoStatusName(string? statusCode) => statusCode switch
    {
        "CRE" or "PRT" or "HRO" => "Chờ sửa",
        "INGA" => "Đang sửa",
        "RPRD" => "Sửa xong",
        "CEND" => "Kiểm tra cuối cùng",
        "FNS" => "Đã giao xe",
        "PAID" => "Đã thanh toán",
        _ => "Không xác định"
    };

    /// <summary>BizCarSv.TVO.cs:263-267 — kiểm tra giao dịch dịch vụ có phát sinh phí &gt; 0 VNĐ.</summary>
    public static double CalcCustomerServiceFee(SerRoEntity ro)
    {
        var gross = (ro.Price * ro.Quantity * ro.Factor) * (ro.VAT / 100.0 + 1.0);
        if (string.Equals(ro.ExpenseType, "ROINSURANCE", StringComparison.Ordinal))
            return gross - ro.InsurancePrice;
        return gross;
    }

    /// <summary>HTCMobileTVO.cs:2380, 2515, 2645, 2812 — tính PointRatio theo loại chương trình.</summary>
    public static double CalcBenefitPointRatio(MstProgramEntity p)
    {
        if (string.Equals(p.ProgramType, "SERVICE", StringComparison.OrdinalIgnoreCase))
            return Math.Round(p.PointRatio, 2);
        if (p.AmountUnit <= 0) return Math.Round(p.PointRatio, 2);
        if (string.Equals(p.ProgramType, "PRPROGRAM", StringComparison.OrdinalIgnoreCase))
            return Math.Round(1.0 / p.AmountUnit, 2);
        return Math.Round(p.Point / p.AmountUnit, 2);
    }

    /// <summary>Tính tiền chiết khấu = Round(AmountForDC * PolicyDiscountRate / 100, 2).</summary>
    public static double CalcDiscountAmount(double amountForDc, double discountRate)
        => Math.Round(amountForDc * discountRate / 100.0, 2);

    /// <summary>Tính RankActionType (UP / KEEP / DOWN) từ điểm &amp; lượt dịch vụ so với ngưỡng chính sách.</summary>
    public static string CalcRankActionType(CrdCardCalcRankEntity r)
    {
        if (!string.IsNullOrWhiteSpace(r.RankActionType)) return r.RankActionType;
        if ((r.PointUpBegin > 0 && r.PointCardRank >= r.PointUpBegin)
            || (r.QtyVisitUpBegin > 0 && r.QtyVisitAvail >= r.QtyVisitUpBegin))
            return "UP";
        if ((r.PointKeepBegin > 0 && r.PointCardRank >= r.PointKeepBegin)
            || (r.QtyVisitKeepBegin > 0 && r.QtyVisitAvail >= r.QtyVisitKeepBegin))
            return "KEEP";
        return "DOWN";
    }

    /// <summary>ApiControllerBase.cs:702-743 — định dạng chuỗi Message lỗi 1:1.</summary>
    public static string BuildErrorMessage(Exception ex, string defaultErrorCode, List<(string Key, string Value)> baseParams)
    {
        var errorCode = ex is HtcMobileException hex ? hex.ErrorCode : defaultErrorCode;
        var allParams = new List<(string Key, string Value)>(baseParams);
        if (ex is HtcMobileException hex2)
        {
            foreach (var kv in hex2.ErrorParams)
            {
                if (!allParams.Any(x => x.Key == kv.Key && x.Value == kv.Value))
                    allParams.Add(kv);
            }
        }
        else
        {
            allParams.Add(("Exception.Message", ex.Message));
        }

        var sb = new StringBuilder();
        sb.Append($"Error Code: {errorCode}");
        sb.Append("<br/>--------------------------------------------------------<br/>");
        foreach (var (k, v) in allParams)
        {
            var ek = WebUtility.HtmlEncode(k).Replace("\n", "<br/>");
            var ev = WebUtility.HtmlEncode(v).Replace("\n", "<br/>");
            sb.Append(ek).Append(" = ").Append(ev);
            sb.Append("<br/>--------------------------------------------------------<br/>");
        }
        return sb.ToString();
    }

    /// <summary>Tạo c_K_DT_Sys chuẩn cho MembershipController.ReqMemberRegisterUpdStatus.</summary>
    public static c_K_DT_Sys BuildSysInfo(string tid, string errorCode, List<(string Key, string Value)>? errParams = null)
    {
        var sys = new c_K_DT_Sys
        {
            Lst_c_K_DT_SysInfo = new List<c_K_DT_SysInfo>
            {
                new() { Tid = tid, ErrorCode = errorCode, FlagWarning = "0", FlagCompress = "0", FlagEncrypt = "0" }
            }
        };
        if (errParams != null)
        {
            foreach (var (k, v) in errParams)
                sys.Lst_c_K_DT_SysError.Add(new c_K_DT_SysError { PCode = k, PVal = v });
        }
        return sys;
    }
}
