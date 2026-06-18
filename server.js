require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 5000;

// Middlewares
app.use(cors());
app.use(express.json());

// MongoDB Connection Setup
const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`MongoDB Connection Error: ${error.message}`);
    // Do not crash the app, but log and retry or let the endpoints report connection errors
  }
};
connectDB();

// Mongoose Schema & Model for Contact
const contactSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [
        /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/,
        'Please provide a valid email address'
      ]
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true
    },
    gender: {
      type: String,
      required: [true, 'Gender is required'],
      enum: {
        values: ['Male', 'Female', 'Other'],
        message: '{VALUE} is not a valid gender (must be Male, Female, or Other)'
      },
      trim: true
    },
    address: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

const Contact = mongoose.model('Contact', contactSchema);

// Helper function to check valid MongoDB ObjectId
const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// API Routes

// Root / Welcome Route
app.get('/', (req, res) => {
  res.json({
    message: 'Welcome to the Contact Management API',
    endpoints: {
      createContact: 'POST /api/contacts',
      getAllContacts: 'GET /api/contacts',
      getContactById: 'GET /api/contacts/:id',
      updateContact: 'PUT /api/contacts/:id',
      deleteContact: 'DELETE /api/contacts/:id'
    }
  });
});

// 1. Create a Contact
app.post('/api/contacts', async (req, res, next) => {
  try {
    const { name, email, phone, gender, address } = req.body;
    
    // Check if duplicate email before trying to insert to avoid raw mongo driver errors
    const existingContact = await Contact.findOne({ email });
    if (existingContact) {
      return res.status(400).json({ error: 'Email already exists' });
    }

    const contact = new Contact({ name, email, phone, gender, address });
    const savedContact = await contact.save();
    res.status(201).json(savedContact);
  } catch (error) {
    next(error);
  }
});

// 2. Read All Contacts
app.get('/api/contacts', async (req, res, next) => {
  try {
    const contacts = await Contact.find({}).sort({ createdAt: -1 });
    res.status(200).json(contacts);
  } catch (error) {
    next(error);
  }
});

// 3. Read Single Contact
app.get('/api/contacts/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid contact ID format' });
    }

    const contact = await Contact.findById(id);
    if (!contact) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    res.status(200).json(contact);
  } catch (error) {
    next(error);
  }
});

// 4. Update Contact
app.put('/api/contacts/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid contact ID format' });
    }

    const { name, email, phone, gender, address } = req.body;

    // Check for email duplication if email is being updated
    if (email) {
      const existingContact = await Contact.findOne({ email, _id: { $ne: id } });
      if (existingContact) {
        return res.status(400).json({ error: 'Email already in use by another contact' });
      }
    }

    const updatedContact = await Contact.findByIdAndUpdate(
      id,
      { name, email, phone, gender, address },
      { new: true, runValidators: true }
    );

    if (!updatedContact) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    res.status(200).json(updatedContact);
  } catch (error) {
    next(error);
  }
});

// 5. Delete Contact
app.delete('/api/contacts/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid contact ID format' });
    }

    const deletedContact = await Contact.findByIdAndDelete(id);
    if (!deletedContact) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    res.status(200).json({ message: 'Contact deleted successfully', contact: deletedContact });
  } catch (error) {
    next(error);
  }
});

// Global Error Handling Middleware
app.use((err, req, res, next) => {
  console.error('Error Stack:', err.stack);

  // Mongoose validation errors
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((val) => val.message);
    return res.status(400).json({ error: 'Validation Error', details: messages });
  }

  // Mongoose CastError (e.g. invalid ObjectId format inside DB queries)
  if (err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid ID format or value' });
  }

  // Handle duplicate key error (MongoDB code 11000)
  if (err.code === 11000) {
    return res.status(400).json({ error: 'Duplicate field value entered' });
  }

  // Default server error
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message || 'An unexpected error occurred'
  });
});

// Start listening
app.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});
