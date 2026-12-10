import fs from 'fs';
import path from 'path';
import { AlbumProject } from '../shared/types';
import { ensureAppDirs, getProjectsDir } from './paths';

export function listProjects(): AlbumProject[] {
  ensureAppDirs();
  const dir = getProjectsDir();
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const projects: AlbumProject[] = [];
  for (const file of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8'));
      projects.push(raw);
    } catch {
      // skip corrupt file
    }
  }
  return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function saveProject(project: AlbumProject): AlbumProject {
  ensureAppDirs();
  const updated: AlbumProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  const filePath = path.join(getProjectsDir(), `${project.id}.json`);
  fs.writeFileSync(filePath, JSON.stringify(updated, null, 2), 'utf-8');
  return updated;
}

export function deleteProject(projectId: string): boolean {
  const filePath = path.join(getProjectsDir(), `${projectId}.json`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    return true;
  }
  return false;
}
