import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261125235731 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "invoice" drop constraint if exists "invoice_document_key_unique";`);
    this.addSql(`alter table if exists "invoice" drop constraint if exists "invoice_template_id_check";`);

    this.addSql(`alter table if exists "invoice" add column if not exists "document_key" text null, add column if not exists "document_snapshot" jsonb null, add column if not exists "pdf_file_id" text null;`);
    this.addSql(`alter table if exists "invoice" alter column "template_id" type text using ("template_id"::text);`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_invoice_document_key_unique" ON "invoice" ("document_key") WHERE document_key IS NOT NULL AND (deleted_at IS NULL OR deleted_at IS NOT NULL);`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_invoice_document_key_unique";`);
    this.addSql(`alter table if exists "invoice" drop column if exists "document_key", drop column if exists "document_snapshot", drop column if exists "pdf_file_id";`);

    this.addSql(`alter table if exists "invoice" add constraint "invoice_template_id_check" check("template_id" in ('clean', 'classic', 'compact'));`);
  }

}
