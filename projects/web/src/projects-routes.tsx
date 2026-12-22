import { Route } from 'react-router-dom';
import AreaPage from './routes/areas/AreaPage.js';
import Areas from './routes/areas/Areas.js';
import ProjectDetail, { OldAreaLink } from './routes/areas/ProjectDetail.js';
import Projects from './routes/Projects.js';

export default [
    <Route key="areas" path="/areas" element={<Areas />} />,
    <Route key="area" path="/areas/:slug" element={<AreaPage />} />,
    <Route key="projects" path="/projects" element={<Projects />} />,
    <Route key="project" path="/projects/:area/:slug" element={<ProjectDetail />} />,
    // The address an area had before it got its own page.
    <Route key="projects-old-area" path="/projects/:area" element={<OldAreaLink />} />,
  ];
