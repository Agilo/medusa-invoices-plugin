import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261126182132 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "invoice_settings" add column if not exists "custom_template" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "invoice_settings" drop column if exists "custom_template";`);
  }

}
