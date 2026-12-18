import type { Metadata } from "next";
import { RiBookOpenLine, RiKeyboardLine, RiLock2Line, RiUploadCloud2Line } from "@remixicon/react";
import { Accordion, AccordionItem } from "@/components/base/accordion/accordion";
import { Kbd } from "@/components/base/kbd/kbd";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Help & Support",
};

export default function HelpSupportPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Help & Support"
        description="Operational guidance, keyboard shortcuts, and security policies for the Asset Management platform."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <div className="flex flex-col gap-2 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-background-secondary-default text-foreground-icon-primary">
            <RiKeyboardLine className="size-4.5" aria-hidden />
          </span>
          <h2 className="text-headline-medium text-text-primary">Global Search</h2>
          <p className="text-body-regular text-text-secondary">
            Press <Kbd>⌘K</Kbd> or <Kbd>Ctrl+K</Kbd> from any screen to search workspace files, folders, and tags.
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-background-secondary-default text-foreground-icon-primary">
            <RiLock2Line className="size-4.5" aria-hidden />
          </span>
          <h2 className="text-headline-medium text-text-primary">Role-Based Governance</h2>
          <p className="text-body-regular text-text-secondary">
            All documents and folders are visible across authenticated workspace members, while user, audit, and system actions follow Super Admin, Admin, and User role rules.
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-background-secondary-default text-foreground-icon-primary">
            <RiUploadCloud2Line className="size-4.5" aria-hidden />
          </span>
          <h2 className="text-headline-medium text-text-primary">Version Control &amp; Trash</h2>
          <p className="text-body-regular text-text-secondary">
            Deleted assets stay recoverable in Trash for the configured retention period (30 days by default).
          </p>
        </div>
      </div>

      <section className="rounded-3xl border border-border-button-default bg-background-primary-default p-6">
        <div className="mb-4 flex items-center gap-2">
          <RiBookOpenLine className="size-5 text-foreground-icon-secondary" aria-hidden />
          <h2 className="text-title-3-semibold text-text-primary">Frequently Asked Questions</h2>
        </div>
        <Accordion defaultExpandedKeys={["workspace"]}>
          <AccordionItem id="workspace" title="Who can view workspace folders and documents?">
            <p className="text-body-regular text-text-secondary">
              Every authenticated User, Admin, and Super Admin can browse, preview, and download all active workspace documents and folders. Regular users can rename, edit, move, or delete assets they uploaded, while Admins and Super Admins can manage all workspace assets.
            </p>
          </AccordionItem>
          <AccordionItem id="versions" title="What happens when I restore a previous file version?">
            <p className="text-body-regular text-text-secondary">
              Restoring an earlier version creates a brand-new current version with the restored binary and metadata, preserving the complete audit and version history without overwriting prior records.
            </p>
          </AccordionItem>
          <AccordionItem id="roles" title="What is the difference between Super Admin, Admin, and User?">
            <p className="text-body-regular text-text-secondary">
              Users browse, upload, preview, download, and manage their own assets. Admins also manage users, activity logs, reports, and all folders/files. Super Admins have complete system authority including roles, security policies, upload limits, and system branding.
            </p>
          </AccordionItem>
        </Accordion>
      </section>
    </div>
  );
}
