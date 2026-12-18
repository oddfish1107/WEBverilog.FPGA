WEBverilog.FPGA - Vivado 2025.2 Web IDE Project Storage Directory
=================================================================

All Vivado 2025.2 Web IDE user projects are stored in this `projects/` folder.

Directory Layout:
  projects/
    workspace-manifest.json       Workspace index of all stored projects
    <project_id>/
      project.json                Web IDE project metadata and file index
      <project_name>.xpr          AMD Vivado 2025.2 compatible project file
      src/                        RTL design sources (.v, .sv, .vh)
      constraints/ or constrs/    Basys 3 XDC constraint files (.xdc)
      sim/                        Behavioral simulation testbenches (.v, .sv)
      ip/                         IP catalog configurations (.xci, .coe)

Moving Projects to Another Computer:
  Option 1 (Direct Copy):
    Copy this entire `projects/` folder into the repository root on the new
    computer. When you start the local server, all projects appear automatically.

  Option 2 (Drag-and-Drop / Backup Restore):
    Drag and drop this entire `projects/` folder, any individual project folder,
    or an exported `.zip` backup directly onto the Web IDE Start Page to restore
    all projects immediately (works both locally and on GitHub Pages).

Desktop Vivado Compatibility:
  Each project folder also includes a `<project_name>.xpr` file targeting
  AMD Artix-7 (xc7a35tcpg236-1) so it can be opened directly in Desktop Vivado.
