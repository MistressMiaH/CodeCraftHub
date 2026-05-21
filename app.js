const express = require('express');
const fs = require('fs');
const path = require('path');

// Initialize the Express app
const app = express();

// Middleware to parse JSON bodies
app.use(express.json());

// Path to the data file
const DATA_FILE = path.join(__dirname, 'courses.json');

// Allowed statuses
const ALLOWED_STATUSES = ['Not Started', 'In Progress', 'Completed'];

// Ensure the data file exists; create it with an empty array if missing
async function ensureDataFile() {
  try {
    await fs.promises.access(DATA_FILE, fs.constants.F_OK);
    // File exists
  } catch (err) {
    // File does not exist; create with an empty array
    await fs.promises.writeFile(DATA_FILE, '[]', 'utf8');
    console.log('Created new data file: courses.json');
  }
}

// Read all courses from the JSON file
async function readCourses() {
  const data = await fs.promises.readFile(DATA_FILE, 'utf8');
  try {
    const courses = JSON.parse(data);
    if (!Array.isArray(courses)) {
      throw new Error('Invalid data format: expected an array');
    }
    return courses;
  } catch (err) {
    // Propagate parse or format errors to caller
    throw new Error('Failed to parse courses data');
  }
}

// Write all courses to the JSON file
async function writeCourses(courses) {
  await fs.promises.writeFile(DATA_FILE, JSON.stringify(courses, null, 2), 'utf8');
}

// Validate date in YYYY-MM-DD format and ensure it's a valid calendar date
function isValidDateYYYYMMDD(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return false;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const date = new Date(year, month - 1, day);
  // Check that the date components match (to catch invalid dates like 2023-02-30)
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

// Validate a course object for creation or update
function validateCourseInput({ name, description, target_date, status }) {
  const errors = [];

  if (!name || typeof name !== 'string' || name.trim() === '') {
    errors.push('name is required and must be a non-empty string');
  }
  if (!description || typeof description !== 'string' || description.trim() === '') {
    errors.push('description is required and must be a non-empty string');
  }
  if (!target_date || typeof target_date !== 'string' || !isValidDateYYYYMMDD(target_date)) {
    errors.push('target_date is required and must be in format YYYY-MM-DD (valid date)');
  }
  if (!status || typeof status !== 'string' || !ALLOWED_STATUSES.includes(status)) {
    errors.push(`status is required and must be one of: ${ALLOWED_STATUSES.join(', ')}`);
  }

  return errors;
}

// Start the server after ensuring the data file exists
async function startServer() {
  await ensureDataFile();

  // GET /api/courses
  // Retrieve all courses
  app.get('/api/courses', async (req, res) => {
    try {
      const courses = await readCourses();
      res.json(courses);
    } catch (err) {
      console.error('Error reading courses:', err.message);
      res.status(500).json({ error: 'Failed to read courses data' });
    }
  });

  // GET /api/courses/:id
  // Retrieve a specific course by id
  app.get('/api/courses/:id', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Invalid course id' });
    }

    try {
      const courses = await readCourses();
      const course = courses.find((c) => c.id === id);
      if (!course) {
        return res.status(404).json({ error: 'Course not found' });
      }
      res.json(course);
    } catch (err) {
      console.error('Error retrieving course:', err.message);
      res.status(500).json({ error: 'Failed to retrieve course' });
    }
  });

  // POST /api/courses
  // Create a new course
  app.post('/api/courses', async (req, res) => {
    const { name, description, target_date, status } = req.body;

    // Basic validation
    const validationErrors = validateCourseInput({ name, description, target_date, status });
    if (validationErrors.length > 0) {
      return res.status(400).json({ error: 'Validation failed', details: validationErrors });
    }

    try {
      const courses = await readCourses();
      // Auto-increment id: max existing id + 1
      const maxId = courses.reduce((max, c) => (c.id > max ? c.id : max), 0);
      const newCourse = {
        id: maxId + 1,
        name: name.trim(),
        description: description.trim(),
        target_date,
        status,
        created_at: new Date().toISOString(),
      };

      courses.push(newCourse);
      await writeCourses(courses);

      res.status(201).json(newCourse);
    } catch (err) {
      console.error('Error creating course:', err.message);
      res.status(500).json({ error: 'Failed to create course' });
    }
  });

  // PUT /api/courses/:id
  // Update an existing course
  app.put('/api/courses/:id', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Invalid course id' });
    }

    const { name, description, target_date, status } = req.body;
    // Validate inputs (all fields required for update in this simple API)
    const validationErrors = validateCourseInput({ name, description, target_date, status });
    if (validationErrors.length > 0) {
      return res.status(400).json({ error: 'Validation failed', details: validationErrors });
    }

    try {
      const courses = await readCourses();
      const index = courses.findIndex((c) => c.id === id);
      if (index === -1) {
        return res.status(404).json({ error: 'Course not found' });
      }

      // Preserve created_at; update fields
      const existing = courses[index];
      const updatedCourse = {
        ...existing,
        name: name.trim(),
        description: description.trim(),
        target_date,
        status,
        // created_at remains unchanged
      };

      courses[index] = updatedCourse;
      await writeCourses(courses);

      res.json(updatedCourse);
    } catch (err) {
      console.error('Error updating course:', err.message);
      res.status(500).json({ error: 'Failed to update course' });
    }
  });

  // DELETE /api/courses/:id
  // Delete a course
  app.delete('/api/courses/:id', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Invalid course id' });
    }

    try {
      const courses = await readCourses();
      const index = courses.findIndex((c) => c.id === id);
      if (index === -1) {
        return res.status(404).json({ error: 'Course not found' });
      }

      // Remove the course
      courses.splice(index, 1);
      await writeCourses(courses);

      // Respond with no content to indicate successful deletion
      res.status(204).send();
    } catch (err) {
      console.error('Error deleting course:', err.message);
      res.status(500).json({ error: 'Failed to delete course' });
    }
  });

  // Start listening on port 5000
  const PORT = 5000;
  app.listen(PORT, () => {
    console.log(`CodeCraftHub API is running on http://localhost:${PORT}`);
    console.log('Endpoints:');
    console.log('  GET /api/courses            -> Get all courses');
    console.log('  GET /api/courses/:id        -> Get a specific course');
    console.log('  POST /api/courses           -> Add a new course');
    console.log('  PUT /api/courses/:id        -> Update a course');
    console.log('  DELETE /api/courses/:id     -> Delete a course');
  });
}

// Start the server with initialization
startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});