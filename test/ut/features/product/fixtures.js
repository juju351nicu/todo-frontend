/** DBマスターを表す検証データ。製品の定義は製品sourceへ固定しない。 */
export const productCatalog = (projectId = 1, canManage = true) => ({
  canManage,
  products: [
    ["WORK_MANAGEMENT", "Work Management"],
    ["WORK_TOOLS", "work-tools"],
    ["OPTIMUS_MAIN", "Optimus Main"],
    ["OPTIMUS_EDI", "Optimus EDI"],
  ].map(([productKey, displayName]) => ({
    projectId,
    productKey,
    displayName,
    active: true,
    version: 0,
    updatedAt: "2026-12-12T00:00:00Z",
  })),
});
