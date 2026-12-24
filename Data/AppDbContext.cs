using Microsoft.EntityFrameworkCore;
using MiniMobile.Models;

namespace MiniMobile.Data;

/// <summary>DbContext SQLite/PostgreSQL cho toàn bộ các phân hệ của MiniMobile.</summary>
public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    // 1. AppointmentServiceController
    public DbSet<SerAppEntity> SerApps => Set<SerAppEntity>();

    // 2. HTCReportController (DMS Sales + DMS Service + Loyalty Membership)
    public DbSet<DlsDealCustomerEntity> DlsDealCustomers => Set<DlsDealCustomerEntity>();
    public DbSet<SerRoEntity> SerRos => Set<SerRoEntity>();
    public DbSet<CrdCardEntity> CrdCards => Set<CrdCardEntity>();
    public DbSet<MstCardTypeEntity> MstCardTypes => Set<MstCardTypeEntity>();
    public DbSet<CrdCardTransactionEntity> CrdCardTransactions => Set<CrdCardTransactionEntity>();
    public DbSet<MstProgramEntity> MstPrograms => Set<MstProgramEntity>();
    public DbSet<CrdMemberEntity> CrdMembers => Set<CrdMemberEntity>();
    public DbSet<CrdMemberDiscountTransactionEntity> CrdMemberDiscountTransactions => Set<CrdMemberDiscountTransactionEntity>();
    public DbSet<MstRankPolicyEntity> MstRankPolicies => Set<MstRankPolicyEntity>();
    public DbSet<CrdCardCalcRankEntity> CrdCardCalcRanks => Set<CrdCardCalcRankEntity>();

    // 3. MembershipController
    public DbSet<ReqMemberRegisterEntity> ReqMemberRegisters => Set<ReqMemberRegisterEntity>();
    public DbSet<ReqMemberRegisterAttachFileEntity> ReqMemberRegisterAttachFiles => Set<ReqMemberRegisterAttachFileEntity>();

    // 4. HtcHmobileController (HTC Website + Tablet)
    public DbSet<HtcWebNewsEntity> HtcWebNews => Set<HtcWebNewsEntity>();
    public DbSet<HtcTabletNewsEntity> HtcTabletNews => Set<HtcTabletNewsEntity>();
    public DbSet<HtcWebLocationDiscountEntity> HtcWebLocationDiscounts => Set<HtcWebLocationDiscountEntity>();
    public DbSet<HtcWebPriceOptionEntity> HtcWebPriceOptions => Set<HtcWebPriceOptionEntity>();
    public DbSet<HtcWebProductEntity> HtcWebProducts => Set<HtcWebProductEntity>();
    public DbSet<HtcWebPropertyEntity> HtcWebProperties => Set<HtcWebPropertyEntity>();
    public DbSet<HtcWebVersionEntity> HtcWebVersions => Set<HtcWebVersionEntity>();
    public DbSet<HtcWebSpecEntity> HtcWebSpecs => Set<HtcWebSpecEntity>();
    public DbSet<HtcWebSpecDetailEntity> HtcWebSpecDetails => Set<HtcWebSpecDetailEntity>();
    public DbSet<HtcWebColorEntity> HtcWebColors => Set<HtcWebColorEntity>();

    // 5. Bảo hành/Bảo hiểm & Đánh giá CSAT Xưởng dịch vụ
    public DbSet<SerWarrantyClaimEntity> SerWarrantyClaims => Set<SerWarrantyClaimEntity>();
    public DbSet<SerCsatReviewEntity> SerCsatReviews => Set<SerCsatReviewEntity>();

    // 6. Enterprise Masters, Garage Đa xe (VIN), Triệu hồi & Push Analytics
    public DbSet<MstDealerEntity> MstDealers => Set<MstDealerEntity>();
    public DbSet<MstServiceAdvisorEntity> MstServiceAdvisors => Set<MstServiceAdvisorEntity>();
    public DbSet<CustomerVehicleEntity> CustomerVehicles => Set<CustomerVehicleEntity>();
    public DbSet<MstRecallCampaignEntity> MstRecallCampaigns => Set<MstRecallCampaignEntity>();
    public DbSet<PushCampaignEntity> PushCampaigns => Set<PushCampaignEntity>();

    // 7. Wave 2-3 & Mobile Platform
    public DbSet<MobDeviceRegistryEntity> MobDevices => Set<MobDeviceRegistryEntity>();
    public DbSet<MobSyncConflictEntity> MobSyncConflicts => Set<MobSyncConflictEntity>();
    public DbSet<MobAppReleaseEntity> MobAppReleases => Set<MobAppReleaseEntity>();
    public DbSet<MobCrashTelemetryEntity> MobCrashTelemetries => Set<MobCrashTelemetryEntity>();
    public DbSet<SysGatewayCallLogEntity> SysGatewayCallLogs => Set<SysGatewayCallLogEntity>();
    public DbSet<SysWebhookOutboxEntity> SysWebhookOutboxes => Set<SysWebhookOutboxEntity>();
    public DbSet<MstProvinceEntity> MstProvinces => Set<MstProvinceEntity>();
    public DbSet<MstServiceCatalogEntity> MstServiceCatalogs => Set<MstServiceCatalogEntity>();
    public DbSet<MstPartCatalogEntity> MstPartCatalogs => Set<MstPartCatalogEntity>();
    public DbSet<MstParamEntity> MstParams => Set<MstParamEntity>();
    public DbSet<SerRoDetailEntity> SerRoDetails => Set<SerRoDetailEntity>();
    public DbSet<SerRoSupplementEntity> SerRoSupplements => Set<SerRoSupplementEntity>();
    public DbSet<SerRoQcChecklistEntity> SerRoQcChecklists => Set<SerRoQcChecklistEntity>();
    public DbSet<SerVocTicketEntity> SerVocTickets => Set<SerVocTicketEntity>();
    public DbSet<CrdPointLotEntity> CrdPointLots => Set<CrdPointLotEntity>();
    public DbSet<CrdPointAdjustReqEntity> CrdPointAdjustRequests => Set<CrdPointAdjustReqEntity>();
    public DbSet<CrmTestDriveEntity> CrmTestDrives => Set<CrmTestDriveEntity>();
    public DbSet<CrmQuotationEntity> CrmQuotations => Set<CrmQuotationEntity>();
    public DbSet<SysAuditLogEntity> SysAuditLogs => Set<SysAuditLogEntity>();
    public DbSet<MediaAssetEntity> MediaAssets => Set<MediaAssetEntity>();

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        await MobileRules.CheckAsync(this, cancellationToken);
        return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.Entity<SerAppEntity>().HasIndex(x => x.AppNo);
        modelBuilder.Entity<SerRoEntity>().HasIndex(x => x.ROID);
        modelBuilder.Entity<CrdCardEntity>().HasIndex(x => x.CardNo);
        modelBuilder.Entity<ReqMemberRegisterEntity>().HasIndex(x => x.ReqMemberRegisterCodeSys);
        modelBuilder.Entity<ReqMemberRegisterAttachFileEntity>().HasIndex(x => x.ReqMemberRegisterCodeSys);
        modelBuilder.Entity<SerWarrantyClaimEntity>().HasIndex(x => x.ClaimNo);
        modelBuilder.Entity<SerCsatReviewEntity>().HasIndex(x => x.ReviewNo);
        modelBuilder.Entity<MstDealerEntity>().HasIndex(x => x.DealerCode);
        modelBuilder.Entity<MstServiceAdvisorEntity>().HasIndex(x => x.AdvisorCode);
        modelBuilder.Entity<CustomerVehicleEntity>().HasIndex(x => x.VIN);
        modelBuilder.Entity<CustomerVehicleEntity>().HasIndex(x => x.PlateNo);
        modelBuilder.Entity<MstRecallCampaignEntity>().HasIndex(x => x.CampaignCode);
        modelBuilder.Entity<PushCampaignEntity>().HasIndex(x => x.CampaignCode);
        modelBuilder.Entity<MobDeviceRegistryEntity>().HasIndex(x => x.DeviceId);
        modelBuilder.Entity<MobSyncConflictEntity>().HasIndex(x => x.ConflictCode);
        modelBuilder.Entity<MstParamEntity>().HasIndex(x => x.ParamCode);
        modelBuilder.Entity<SerVocTicketEntity>().HasIndex(x => x.TicketNo);
        modelBuilder.Entity<CrmTestDriveEntity>().HasIndex(x => x.BookingNo);
        modelBuilder.Entity<CrmQuotationEntity>().HasIndex(x => x.QuoteNo);
    }
}
