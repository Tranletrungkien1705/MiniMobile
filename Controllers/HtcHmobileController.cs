using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;

namespace MiniMobile.Controllers;

/// <summary>
/// Port 1:1 từ ERP.HTCMobile.Web/Controllers/HtcHmobileController.cs (đủ 5/5 actions).
/// Bảng: HTCWeb_News, HTCWeb_LocationDiscount, HTCWeb_PriceOption, HTCWeb_Product,
///       HTCWeb_Property, HTCWeb_Version, HTCWeb_Spec, HTCWeb_SpecDetail, HTCWeb_Color, HTCTablet_News.
/// </summary>
[ApiController]
[Authorize]
[Route("api/[controller]/[action]")]
public class HtcHmobileController(AppDbContext db) : ControllerBase
{
    private static readonly List<OtherInfo> WebOtherInfo =
    [
        new OtherInfo
        {
            Stylesheet = "/assets/htc-web.css",
            Javascript = "/assets/htc-web.js",
            PathDomain = "https://hyundai.thanhcong.vn"
        }
    ];

    private static readonly List<OtherInfo> TabletOtherInfo =
    [
        new OtherInfo
        {
            Stylesheet = "/assets/htc-tablet.css",
            Javascript = "/assets/htc-tablet.js",
            PathDomain = "https://htcmobile.netdeal.vn"
        }
    ];

    /// <summary>1/5 — POST /api/HtcHmobile/GetNewsFromHTCWebsite (bảng HTCWeb_News, 15 cột).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileNewsHTC<NewsAllData>>> GetNewsFromHTCWebsite(
        [FromBody] GetNewsFromHTCWebsiteInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetNewsFromHTCWebsiteInput không được rỗng." });
        var result = new NewsAllData();
        var errParams = MakeErrParams("GetNewsFromHTCWebsite");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);
            var count = HtcMobileGuards.RefineCount(input.Count);

            var all = await db.HtcWebNews.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(n => new HTCWeb_GetNewsFromHTCWebsite
            {
                Id = n.Id, Title = n.Title, Description = n.Description, TypeId = n.TypeId, Type = n.Type,
                DealerCode = n.DealerCode, DealerName = n.DealerName, Content = n.Content, Image = n.Image,
                DeletionStatus = n.DeletionStatus, FlagActive = n.FlagActive, CreateDateTime = n.CreateDateTime,
                LogLUDateTime = n.LogLUDateTime, PublishDateTime = n.PublishDateTime, DeletionDateTime = n.DeletionDateTime
            }).ToList();
            result.GetWebOtherInformation = WebOtherInfo;

            return Ok(new ServiceResultMobileNewsHTC<NewsAllData> { Message = "0", News = result });
        }
        catch (Exception ex)
        {
            var errCode = ex is HtcMobileException hex ? hex.ErrorCode : "GetNewsFromHTCWebsite";
            return Ok(new ServiceResultMobileNewsHTC<NewsAllData> { Message = errCode, News = result });
        }
    }

    /// <summary>2/5 — POST /api/HtcHmobile/GetFees (bảng HTCWeb_LocationDiscount 11 cột + HTCWeb_PriceOption 10 cột).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileGetFeesHTC<AreaFeesAllData, OtherFeesAllData>>> GetFees(
        [FromBody] GetFeesFromHTCWebsiteInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetFeesFromHTCWebsiteInput không được rỗng." });
        var areaFees = new AreaFeesAllData();
        var otherFees = new OtherFeesAllData();
        var errParams = MakeErrParams("GetFees");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);
            var count = HtcMobileGuards.RefineCount(input.Count);

            var allAreas = await db.HtcWebLocationDiscounts.AsNoTracking().OrderBy(x => x.Order).ToListAsync();
            var matchedAreas = allAreas.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();
            areaFees.ItemCount = matchedAreas.Count;
            areaFees.Items = matchedAreas.Take((int)Math.Min(count, int.MaxValue)).Select(a => new LocationDiscountsAPI
            {
                Id = a.Id, Name = a.Name, StampDuty = a.StampDuty, RegistrationFee = a.RegistrationFee,
                Unit = a.Unit, CreateDateTime = a.CreateDateTime, LogLUDateTime = a.LogLUDateTime,
                DeletionDateTime = a.DeletionDateTime, Order = a.Order,
                DeletionStatus = a.DeletionStatus, FlagActive = a.FlagActive
            }).ToList();

            var allOther = await db.HtcWebPriceOptions.AsNoTracking().OrderBy(x => x.Order).ToListAsync();
            var matchedOther = allOther.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();
            otherFees.ItemCount = matchedOther.Count;
            otherFees.Items = matchedOther.Take((int)Math.Min(count, int.MaxValue)).Select(o => new PriceOptionAPI
            {
                FeeId = o.FeeId, FeeName = o.FeeName, FeeValue = o.FeeValue, Unit = o.Unit,
                CreateDateTime = o.CreateDateTime, LogLUDateTime = o.LogLUDateTime,
                DeletionDateTime = o.DeletionDateTime, Order = o.Order,
                DeletionStatus = o.DeletionStatus, FlagActive = o.FlagActive
            }).ToList();

            return Ok(new ServiceResultMobileGetFeesHTC<AreaFeesAllData, OtherFeesAllData>
            {
                Message = "0",
                AreaFees = areaFees,
                OtherFees = otherFees
            });
        }
        catch (Exception ex)
        {
            var errCode = ex is HtcMobileException hex ? hex.ErrorCode : "GetFees";
            return Ok(new ServiceResultMobileGetFeesHTC<AreaFeesAllData, OtherFeesAllData>
            {
                Message = errCode,
                AreaFees = areaFees,
                OtherFees = otherFees
            });
        }
    }

    /// <summary>3/5 — POST /api/HtcHmobile/GetCars (6 bảng: Product, Property, Version, Spec, SpecDetail, Color).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileGetCarsHTC<CarsAllData, PropertysAllData, VersionsAllData, SpecsAllData, SpecDetailsAllData, ColorsAllData>>> GetCars(
        [FromBody] GetCarsFromHTCWebsiteInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetCarsFromHTCWebsiteInput không được rỗng." });
        var cars = new CarsAllData();
        var props = new PropertysAllData();
        var versions = new VersionsAllData();
        var specs = new SpecsAllData();
        var specDetails = new SpecDetailsAllData();
        var colors = new ColorsAllData();
        var errParams = MakeErrParams("GetCars");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);
            var count = (int)Math.Min(HtcMobileGuards.RefineCount(input.Count), int.MaxValue);

            var allCars = (await db.HtcWebProducts.AsNoTracking().OrderBy(x => x.Id).ToListAsync())
                .Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();
            cars.ItemCount = allCars.Count;
            cars.Items = allCars.Take(count).Select(c => new ProductsAPI
            {
                Id = c.Id, CategoryId = c.CategoryId, CategoryName = c.CategoryName, Name = c.Name,
                ModelCode = c.ModelCode, Slogan = c.Slogan, ShortDescription = c.ShortDescription,
                Image = c.Image, Thumbnail = c.Thumbnail, Catalog = c.Catalog, CreateDateTime = c.CreateDateTime,
                LogLUDateTime = c.LogLUDateTime, DeletionDateTime = c.DeletionDateTime,
                DeletionStatus = c.DeletionStatus, FlagActive = c.FlagActive, HasTestDrive = c.HasTestDrive,
                FuelType = string.IsNullOrWhiteSpace(c.FuelType) ? "ICE" : c.FuelType,
                BaseWarrantyYears = c.BaseWarrantyYears > 0 ? c.BaseWarrantyYears : 5,
                BaseWarrantyKm = c.BaseWarrantyKm > 0 ? c.BaseWarrantyKm : 100000
            }).ToList();

            var allProps = (await db.HtcWebProperties.AsNoTracking().OrderBy(x => x.Order).ToListAsync())
                .Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();
            props.ItemCount = allProps.Count;
            props.Items = allProps.Take(count).Select(p => new PropertysAPI
            {
                Id = p.Id, CarId = p.CarId, Title = p.Title, HtmlForPC = p.HtmlForPC,
                HtmlForMobileWeb = p.HtmlForMobileWeb, HtmlForMobileApp = p.HtmlForMobileApp,
                Order = p.Order, FlagActive = p.FlagActive, DeletionDateTime = p.DeletionDateTime,
                DeletionStatus = p.DeletionStatus
            }).ToList();
            props.GetWebOtherInformation = WebOtherInfo;

            var allVers = (await db.HtcWebVersions.AsNoTracking().OrderBy(x => x.Id).ToListAsync())
                .Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();
            versions.ItemCount = allVers.Count;
            versions.Items = allVers.Take(count).Select(v => new VersionsAPI
            {
                Id = v.Id, CarId = v.CarId, VersionName = v.VersionName, Price = v.Price,
                Unit = v.Unit, Capacity = v.Capacity, Gear = v.Gear, FlagActive = v.FlagActive,
                DeletionDateTime = v.DeletionDateTime, DeletionStatus = v.DeletionStatus
            }).ToList();

            var allSpecs = (await db.HtcWebSpecs.AsNoTracking().OrderBy(x => x.Order).ToListAsync())
                .Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();
            specs.ItemCount = allSpecs.Count;
            specs.Items = allSpecs.Take(count).Select(s => new SpecsAPI
            {
                Id = s.Id, Name = s.Name, SpecType = s.SpecType, Order = s.Order, FlagActive = s.FlagActive,
                DeletionDateTime = s.DeletionDateTime, DeletionStatus = s.DeletionStatus
            }).ToList();

            var allSpecDtls = (await db.HtcWebSpecDetails.AsNoTracking().OrderBy(x => x.Order).ToListAsync())
                .Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();
            specDetails.ItemCount = allSpecDtls.Count;
            specDetails.Items = allSpecDtls.Take(count).Select(d => new SpecDetailsAPI
            {
                Id = d.Id, SpecId = d.SpecId, VersionId = d.VersionId, Name = d.Name, Value = d.Value,
                Order = d.Order, FlagActive = d.FlagActive, DeletionDateTime = d.DeletionDateTime,
                DeletionStatus = d.DeletionStatus
            }).ToList();

            var allColors = (await db.HtcWebColors.AsNoTracking().OrderBy(x => x.Id).ToListAsync())
                .Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();
            colors.ItemCount = allColors.Count;
            colors.Items = allColors.Take(count).Select(c => new ColorsAPI
            {
                CarId = c.CarId, Image = c.Image,
                Image360List = ParseUrlList(c.Image360ListJson).Select(u => new FileItem { Url = u }).ToList(),
                Color = c.Color, ColorName = c.ColorName, FlagActive = c.FlagActive,
                DeletionDateTime = c.DeletionDateTime, DeletionStatus = c.DeletionStatus
            }).ToList();

            return Ok(new ServiceResultMobileGetCarsHTC<CarsAllData, PropertysAllData, VersionsAllData, SpecsAllData, SpecDetailsAllData, ColorsAllData>
            {
                Message = "0",
                Cars = cars, Properties = props, Versions = versions,
                Specs = specs, SpecDetails = specDetails, Colors = colors
            });
        }
        catch (Exception ex)
        {
            var errCode = ex is HtcMobileException hex ? hex.ErrorCode : "GetCars";
            return Ok(new ServiceResultMobileGetCarsHTC<CarsAllData, PropertysAllData, VersionsAllData, SpecsAllData, SpecDetailsAllData, ColorsAllData>
            {
                Message = errCode,
                Cars = cars, Properties = props, Versions = versions,
                Specs = specs, SpecDetails = specDetails, Colors = colors
            });
        }
    }

    /// <summary>4/5 — POST /api/HtcHmobile/Get360Images (bảng HTCWeb_Color / HTCWeb_Image360, 10 cột).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileGetImages360HTC<Images360AllData>>> Get360Images(
        [FromBody] GetImages360FromHTCWebsiteInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetImages360FromHTCWebsiteInput không được rỗng." });
        var result = new Images360AllData();
        var errParams = MakeErrParams("GetImages360");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);
            var count = HtcMobileGuards.RefineCount(input.Count);

            var all = await db.HtcWebColors.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.CarColors = matched.Take((int)Math.Min(count, int.MaxValue)).Select(c => new Images360API
            {
                CarId = c.CarId, Image = c.Image, Image360List = ParseUrlList(c.Image360ListJson),
                Color = c.Color, ColorName = c.ColorName, FlagActive = c.FlagActive,
                CreateDateTime = c.CreateDateTime, LogLUDateTime = c.LogLUDateTime,
                DeletionDateTime = c.DeletionDateTime, DeletionStatus = c.DeletionStatus
            }).ToList();

            return Ok(new ServiceResultMobileGetImages360HTC<Images360AllData> { Message = "0", Images360 = result });
        }
        catch (Exception ex)
        {
            var errCode = ex is HtcMobileException hex ? hex.ErrorCode : "GetImages360";
            return Ok(new ServiceResultMobileGetImages360HTC<Images360AllData> { Message = errCode, Images360 = result });
        }
    }

    /// <summary>5/5 — POST /api/HtcHmobile/GetNewsFromHTCTablet (bảng HTCTablet_News, 14 cột).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileNewsHTCTablet<NewsHTCTabletAllData>>> GetNewsFromHTCTablet(
        [FromBody] GetNewsFromHTCTabletInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetNewsFromHTCTabletInput không được rỗng." });
        var result = new NewsHTCTabletAllData();
        var errParams = MakeErrParams("GetNewsFromHTCTablet");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);
            var count = HtcMobileGuards.RefineCount(input.Count);

            var all = await db.HtcTabletNews.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(n => new NewsHTCTabletAPI
            {
                Id = n.Id, Title = n.Title, Description = n.Description, TypeId = n.TypeId, Type = n.Type,
                DealerCode = n.DealerCode, DealerName = n.DealerName, Content = n.Content, Image = n.Image,
                DeletionStatus = n.DeletionStatus, FlagActive = n.FlagActive, CreateDateTime = n.CreateDateTime,
                LogLUDateTime = n.LogLUDateTime, DeletionDateTime = n.DeletionDateTime
            }).ToList();
            result.GetTabletInformation = TabletOtherInfo;

            return Ok(new ServiceResultMobileNewsHTCTablet<NewsHTCTabletAllData> { Message = "0", News = result });
        }
        catch (Exception ex)
        {
            var errCode = ex is HtcMobileException hex ? hex.ErrorCode : "GetNewsFromHTCTablet";
            return Ok(new ServiceResultMobileNewsHTCTablet<NewsHTCTabletAllData> { Message = errCode, News = result });
        }
    }

    private static List<string> ParseUrlList(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<List<string>>(json) ?? new(); }
        catch { return new(); }
    }

    private static List<(string, string)> MakeErrParams(string controllerName) => new()
    {
        ("strControllerName", controllerName),
        ("dtimeSys", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"))
    };
}
