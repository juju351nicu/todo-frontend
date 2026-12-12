/** Project内で管理する製品。コードは不変、表示名と有効状態は変更可能。 */
export interface ProjectProduct {
  projectId: number;
  productKey: string;
  displayName: string;
  active: boolean;
  version: number;
  /** UTCのISO 8601時刻。 */
  updatedAt: string;
}

/** 現在の製品設定と管理可否。保存時にもBackendが再認可する。 */
export interface ProductCatalog {
  products: ProjectProduct[];
  canManage: boolean;
}

/** マスターの表示名と有効状態の入力。 */
export interface ProductInput {
  displayName: string;
  active: boolean;
}

/** 登録要求。commandKeyと本文が同じ要求だけを再送する。 */
export interface ProductCreateRequest extends ProductInput {
  commandKey: string;
  productKey: string;
}

/** 名称・有効状態の変更要求。製品コードはpathで指定し変更しない。 */
export interface ProductUpdateRequest extends ProductInput {
  commandKey: string;
  version: number;
}
