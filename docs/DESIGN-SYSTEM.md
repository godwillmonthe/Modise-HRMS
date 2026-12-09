# Baroju desktop design system

The shell pairs the supplied two-part Baroju mark with a compact wordmark. The orange and blue source images retain their aspect ratios. The full letterhead stays in the branding resources for official documents. All typography, assets and icons are local. Segoe UI follows Windows text rendering and requires no font downloads.

| Role | Light | Dark |
| --- | --- | --- |
| Primary action | #432D73 | #432D73 with white text |
| Navigation rail | #302145 | #302145 |
| Brand accent | #E3352E | #E3352E |
| Workspace | #F7F8FC | #171721 |
| Section surface | #FFFFFF | #23232F |
| Primary text | #1E293B | #F3F2FA |
| Secondary text | #64748B | #BEC0D1 |
| Borders | #E2E8F0 | #424453 |
| Keyboard focus | #7653BF | #C8A5FF |

Muted labels on the light workspace background use #5C6B80 for additional contrast. Primary text on white has a contrast ratio of 14.63:1, secondary text on white 4.76:1, and white text on the primary button 11.28:1. The dark primary text and surface pair is 13.96:1. These checks cover individual colour pairs.

The 60 px header and grouped 228 px navigation rail stay in place while the content pane scrolls. The rail collapses to labelled icon buttons with tooltips. Breadcrumbs show the current workspace or administration page. The account menu provides lock, password change and sign-out. The footer reads the version from the package manifest. Desktop styles reduce spacing and wrap filter groups on narrower viewports.

Use 27 px page titles, 18 px section headings, 14 px body text and 13 px field labels. Controls have a minimum height of 34 px. Use primary buttons for the main task and secondary buttons for navigation and cancellation. Required fields use native validation and a visual marker. Native disclosure elements retain keyboard behaviour and receive a shared visual treatment. Confirmation dialogs focus the safe action, accept Escape, constrain keyboard focus and return focus to the trigger. Existing unsaved-change prompts stay active.

The renderer shares Brand, Avatar, Status, MetricCard, BalanceAmount, transaction grids and form controls. Status labels pair text with icons. Tables use sticky column headings, compact rows and local overflow. Empty views describe the available records. Restore warnings and operation failures remain inline. Toasts announce short-lived success messages.

BalanceAmount displays two decimal days from integer millionths. Exact values are available on hover and in the expandable reconciliation table on the employee balance screen. Policy configuration and posting inputs retain their exact precision. No UI-formatted day amounts feed back into approval or ledger calculations.

Lucide React 1.89.0 supplies locally compiled icons under the ISC licence. Workforce charts use labelled HTML meters with explicit counts. Administrators choose light or dark in Settings. The active appearance carries into the lock screen. On first launch the account screen follows the system preference.

See [UI and UX review](UI-UX-REVIEW.md) for screenshots, verification scope and release gates.
